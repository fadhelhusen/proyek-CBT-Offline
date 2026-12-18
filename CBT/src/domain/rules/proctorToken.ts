import type { LocalProctorTokenHashRecord } from '@/types/cbt-exam';

export const MAX_UNLOCK_ATTEMPTS = 5;

const DAILY_UNLOCK_SALT = 'cbt-darul-muttaqin-daily-unlock-v1';

/**
 * Mengembalikan kunci tanggal lokal (YYYY-MM-DD) sehingga kode pembuka berlaku
 * sepanjang hari ini (24 jam) dan otomatis berganti pada hari berikutnya.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeStudentNameForKey(name: string | null | undefined): string {
  return (name ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function mixHash32(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Murmur3 / SplitMix32 avalanche agar perubahan 1 huruf atau 1 hari menghasilkan angka yang benar-benar acak
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Menghasilkan kode pembuka sesi kunci 6 angka yang unik & acak berdasarkan
 * nama peserta ujian + tanggal hari ini (reset otomatis setiap 24 jam).
 * Kode yang sama dapat dipakai berulang sepanjang hari ini, dan otomatis berubah besok.
 */
export function deriveDailyStudentUnlockToken(
  studentName: string,
  dateKey: string = getLocalDateKey(),
): string {
  const cleanName = normalizeStudentNameForKey(studentName) || 'PESERTA';
  const payload = `${DAILY_UNLOCK_SALT}|${cleanName}|${dateKey}`;
  const laneA = mixHash32(payload, 0x811c9dc5);
  const laneB = mixHash32(`${dateKey}|${cleanName}|${DAILY_UNLOCK_SALT}`, 0x9e3779b9);
  const combined = ((laneA ^ Math.imul(laneB, 0x27d4eb2d)) >>> 0) % 1000000;
  return String(combined).padStart(6, '0');
}

/**
 * Memverifikasi kode pembuka harian 6 angka untuk peserta ujian tertentu (berlaku 24 jam / hari ini,
 * tidak hangus setelah dipakai sekali, dan otomatis tidak berlaku keesokan harinya).
 */
export function verifyDailyStudentUnlockToken(params: {
  rawToken: string;
  studentName: string | null | undefined;
  dateKey?: string;
}): OfflineTokenVerificationResult {
  const formatErr = validateUnlockTokenFormat(params.rawToken);
  if (formatErr) {
    return { valid: false, reason: formatErr };
  }

  const cleanName = normalizeStudentNameForKey(params.studentName);
  if (!cleanName) {
    return {
      valid: false,
      reason: 'Nama peserta belum terbaca. Coba muat ulang halaman ujian.',
    };
  }

  const today = params.dateKey ?? getLocalDateKey();
  const expected = deriveDailyStudentUnlockToken(cleanName, today);
  const candidate = normalizeProctorToken(params.rawToken);

  if (candidate === expected) {
    return { valid: true, matchedJti: `daily:${today}` };
  }

  return {
    valid: false,
    reason: `Kode 6 angka belum cocok untuk ${cleanName} hari ini. Minta kode hari ini ke pengawas ya.`,
  };
}

export function normalizeExamAccessToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function validateExamAccessTokenFormat(raw: string): string | null {
  const clean = normalizeExamAccessToken(raw);
  if (clean.length !== 6) {
    return 'Masukkan 6 huruf kapital dan angka (contoh: KL7H55).';
  }
  return null;
}

export function normalizeProctorToken(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function validateUnlockTokenFormat(raw: string): string | null {
  const clean = normalizeProctorToken(raw);
  if (clean.length !== 6) {
    return 'Masukkan 6 angka kode pembuka (contoh: 482910).';
  }
  return null;
}

export interface OfflineTokenVerificationResult {
  valid: boolean;
  matchedJti?: string;
  reason?: string;
}

/**
 * Verifies a hashed 6-digit numeric Unlock Token offline against local SHA-256 hash records.
 * Supports both exam-specific tokens and global ('*') tokens issued by Admin or verified Pengawas.
 */
export function verifyProctorTokenHashOffline(params: {
  candidateHash: string;
  examId: string;
  storedTokens: LocalProctorTokenHashRecord[];
  failedAttempts: number;
  nowIso?: string;
}): OfflineTokenVerificationResult {
  const { candidateHash, examId, storedTokens, failedAttempts } = params;
  const nowMs = params.nowIso ? Date.parse(params.nowIso) : Date.now();

  if (failedAttempts >= MAX_UNLOCK_ATTEMPTS) {
    return {
      valid: false,
      reason: 'Kamu sudah 5 kali salah memasukkan kode. Minta bantuan pengawas ya.',
    };
  }

  const normalizedHash = candidateHash.trim().toLowerCase();
  if (normalizedHash.length < 32) {
    return { valid: false, reason: 'Kode pembuka harus terdiri dari 6 angka.' };
  }

  const matchingTokens = storedTokens.filter(
    (t) =>
      (t.exam_id === examId || t.exam_id === '*') &&
      t.token_hash.toLowerCase() === normalizedHash,
  );

  if (matchingTokens.length === 0) {
    return {
      valid: false,
      reason:
        storedTokens.length === 0
          ? 'Kode pembuka belum tersedia di HP ini. Minta pengawas membuat kode 6 angka baru ya.'
          : 'Kode 6 angka belum cocok. Cek kembali kode dari pengawas ya.',
    };
  }

  const activeUnused = matchingTokens.find(
    (t) => t.used_locally === 0 && Date.parse(t.expires_at) > nowMs,
  );

  if (activeUnused) {
    return { valid: true, matchedJti: activeUnused.token_jti };
  }

  if (matchingTokens.some((t) => t.used_locally === 1)) {
    return {
      valid: false,
      reason: 'Kode ini sudah pernah dipakai. Minta kode 6 angka baru ke pengawas ya.',
    };
  }

  return {
    valid: false,
    reason: 'Masa berlaku kode sudah habis. Minta kode baru ke pengawas ya.',
  };
}

/**
 * Verifies per-exam access token (Token Soal: 6 karakter kapital, misal KL7H55) offline.
 */
export function verifyExamAccessTokenHashOffline(params: {
  candidateHash: string;
  expectedHash: string | null;
}): { valid: boolean; reason?: string } {
  if (!params.expectedHash) {
    return { valid: true };
  }
  const actual = params.candidateHash.trim().toLowerCase();
  const expected = params.expectedHash.trim().toLowerCase();
  if (actual !== expected) {
    return {
      valid: false,
      reason: 'Kode masuk belum cocok. Periksa 6 kode atau scan ulang QR dari gurumu.',
    };
  }
  return { valid: true };
}
