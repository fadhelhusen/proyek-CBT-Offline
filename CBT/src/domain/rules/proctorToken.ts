import type { LocalProctorTokenHashRecord } from '@/types/educbt';

export const MAX_UNLOCK_ATTEMPTS = 5;

export function normalizeProctorToken(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export interface OfflineTokenVerificationResult {
  valid: boolean;
  matchedJti?: string;
  reason?: string;
}

/**
 * Verifies a hashed Operator Sekolah unlock token offline against local hash records.
 * Supports both exam-specific tokens and school-wide ('*') tokens issued by school_operator.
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
      reason: 'Batas percobaan token unlock (5x) tercapai. Hubungi Operator Sekolah.',
    };
  }

  const normalizedHash = candidateHash.trim().toLowerCase();
  if (normalizedHash.length < 32) {
    return { valid: false, reason: 'Format token unlock tidak valid.' };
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
          ? 'Cache token unlock lokal kosong. Minta Operator Sekolah menerbitkan token sebelum unduh paket.'
          : 'Token unlock tidak cocok. Pastikan memakai Token Unlock Sesi dari Operator Sekolah.',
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
      reason: 'Token unlock ini sudah pernah digunakan (single-use). Minta token baru ke Operator Sekolah.',
    };
  }

  return {
    valid: false,
    reason: 'Masa berlaku token unlock telah habis. Minta token aktif ke Operator Sekolah.',
  };
}

/**
 * Verifies per-exam access token (Token Soal) offline against stored SHA-256 hash.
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
      reason: 'Token soal tidak cocok untuk mata pelajaran ini. Periksa kode token dari pengawas/guru.',
    };
  }
  return { valid: true };
}
