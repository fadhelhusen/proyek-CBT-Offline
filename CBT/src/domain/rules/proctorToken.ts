import type { LocalProctorTokenHashRecord } from '@/types/cbt-exam';

export const MAX_UNLOCK_ATTEMPTS = 5;

export function normalizeExamAccessToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function validateExamAccessTokenFormat(raw: string): string | null {
  const clean = normalizeExamAccessToken(raw);
  if (clean.length !== 6) {
    return 'Token soal harus terdiri dari 6 karakter huruf kapital & angka (contoh: KL7H55).';
  }
  return null;
}

export function normalizeProctorToken(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function validateUnlockTokenFormat(raw: string): string | null {
  const clean = normalizeProctorToken(raw);
  if (clean.length !== 6) {
    return 'Token sesi kunci harus terdiri dari 6 angka (contoh: 482910).';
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
      reason: 'Batas percobaan token sesi kunci (5x) tercapai. Hubungi Pengawas atau Admin.',
    };
  }

  const normalizedHash = candidateHash.trim().toLowerCase();
  if (normalizedHash.length < 32) {
    return { valid: false, reason: 'Format token sesi kunci tidak valid (harus 6 angka).' };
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
          ? 'Belum ada cache token sesi kunci di perangkat. Minta Pengawas atau Admin menerbitkan token 6 angka.'
          : 'Token sesi kunci (6 angka) tidak cocok. Periksa kembali kode dari Pengawas/Admin.',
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
      reason: 'Token sesi kunci ini sudah digunakan (sekali pakai). Minta token 6 angka baru.',
    };
  }

  return {
    valid: false,
    reason: 'Masa berlaku token sesi kunci telah habis. Minta token aktif dari Pengawas/Admin.',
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
      reason: 'Token soal tidak cocok. Pastikan 6 kode kapital (misal KL7H55) atau QR Code benar.',
    };
  }
  return { valid: true };
}
