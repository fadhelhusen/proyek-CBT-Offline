export const VALID_KELAS = ['7', '8', '9'] as const;

export type ValidKelas = (typeof VALID_KELAS)[number];

/**
 * Memeriksa apakah nilai kelas valid (hanya '7', '8', atau '9' tanpa huruf tambahan).
 */
export function isValidKelas(value: string | null | undefined): value is ValidKelas {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed === '7' || trimmed === '8' || trimmed === '9';
}

/**
 * Mengembalikan nilai kelas valid ('7' | '8' | '9') atau fallback jika data lama belum sesuai.
 */
export function normalizeKelas(
  value: string | null | undefined,
  fallback: ValidKelas = '7',
): ValidKelas {
  if (isValidKelas(value)) return value.trim() as ValidKelas;
  const trimmed = (value ?? '').trim();
  if (/^(?:kelas\s*)?7$/i.test(trimmed)) return '7';
  if (/^(?:kelas\s*)?8$/i.test(trimmed)) return '8';
  if (/^(?:kelas\s*)?9$/i.test(trimmed)) return '9';
  return fallback;
}

export function formatKelasLabel(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '-';
  return /^kelas\s+/i.test(trimmed) ? trimmed : `Kelas ${trimmed}`;
}
