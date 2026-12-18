import type { AnswerOption, LocalExamRecord } from '@/types/cbt-exam';

/**
 * Token Soal: 6 karakter huruf kapital & angka (contoh: KL7H55).
 */
const ACCESS_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ACCESS_DIGITS = '23456789';
const ACCESS_ALL = ACCESS_LETTERS + ACCESS_DIGITS;

export function normalizeExamAccessToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function validateExamAccessTokenFormat(raw: string): string | null {
  const clean = normalizeExamAccessToken(raw);
  if (clean.length !== 6) {
    return 'Masukkan 6 huruf kapital dan angka (contoh: KL7H55).';
  }
  if (!/^[A-Z0-9]{6}$/.test(clean)) {
    return 'Kode masuk hanya boleh berisi huruf kapital dan angka.';
  }
  return null;
}

/**
 * Menghasilkan 6 kode huruf kapital + angka (misal KL7H55), dijamin memiliki minimal
 * huruf kapital dan angka agar sesuai format kombinasi.
 */
export function generateExamAccessToken(): string {
  const chars: string[] = [
    ACCESS_LETTERS[Math.floor(Math.random() * ACCESS_LETTERS.length)],
    ACCESS_LETTERS[Math.floor(Math.random() * ACCESS_LETTERS.length)],
    ACCESS_DIGITS[Math.floor(Math.random() * ACCESS_DIGITS.length)],
    ACCESS_DIGITS[Math.floor(Math.random() * ACCESS_DIGITS.length)],
    ACCESS_ALL[Math.floor(Math.random() * ACCESS_ALL.length)],
    ACCESS_ALL[Math.floor(Math.random() * ACCESS_ALL.length)],
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Payload standar QR Code untuk Token Soal.
 */
export function buildExamTokenQrPayload(params: {
  examId: string;
  token: string;
  title?: string;
}): string {
  const cleanToken = normalizeExamAccessToken(params.token);
  return JSON.stringify({
    app: 'CBT',
    type: 'EXAM_ACCESS_TOKEN',
    examId: params.examId,
    token: cleanToken,
  });
}

/**
 * Mengekstrak 6 kode Token Soal dari hasil scan QR Code (JSON, prefiks CBT-TOKEN:, atau teks langsung).
 */
export function parseExamTokenQrPayload(rawQr: string): { token: string; examId?: string } | null {
  const trimmed = rawQr.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { token?: string; examId?: string };
      if (parsed.token) {
        const clean = normalizeExamAccessToken(String(parsed.token));
        if (clean.length === 6) {
          return { token: clean, examId: parsed.examId ? String(parsed.examId) : undefined };
        }
      }
    } catch {
      // Fallback below
    }
  }

  const prefixMatch = trimmed.match(/CBT-TOKEN:([A-Za-z0-9]{6})/i);
  if (prefixMatch?.[1]) {
    return { token: normalizeExamAccessToken(prefixMatch[1]) };
  }

  const direct = normalizeExamAccessToken(trimmed);
  if (direct.length === 6) {
    return { token: direct };
  }

  return null;
}

/**
 * Token Sesi Kunci (Unlock Token): 6 digit angka saja (contoh: 482910).
 */
export function normalizeUnlockToken(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function validateUnlockTokenFormat(raw: string): string | null {
  const clean = normalizeUnlockToken(raw);
  if (clean.length !== 6) {
    return 'Masukkan 6 angka kode pembuka (contoh: 482910).';
  }
  return null;
}

export function generateNumericUnlockToken(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

export function validateQuestionInput(input: {
  questionText: string;
  questionImage?: string | null;
  optionA: string;
  optionAImage?: string | null;
  optionB: string;
  optionBImage?: string | null;
  optionC: string;
  optionCImage?: string | null;
  optionD: string;
  optionDImage?: string | null;
  correctOption: AnswerOption | '';
}): string | null {
  const hasQuestion =
    input.questionText.trim().length >= 3 || Boolean(input.questionImage?.trim());
  if (!hasQuestion) {
    return 'Isi teks pertanyaan (minimal 3 huruf) atau tambahkan gambar soal ya.';
  }
  const hasA = Boolean(input.optionA.trim() || input.optionAImage?.trim());
  const hasB = Boolean(input.optionB.trim() || input.optionBImage?.trim());
  const hasC = Boolean(input.optionC.trim() || input.optionCImage?.trim());
  const hasD = Boolean(input.optionD.trim() || input.optionDImage?.trim());
  if (!hasA || !hasB || !hasC || !hasD) {
    return 'Lengkapi semua pilihan A, B, C, dan D (boleh teks, gambar, atau keduanya).';
  }
  if (!['A', 'B', 'C', 'D'].includes(input.correctOption)) {
    return 'Pilih jawaban yang benar (A, B, C, atau D).';
  }
  return null;
}

export function checkExamScheduleWindow(
  exam: Pick<LocalExamRecord, 'starts_at' | 'ends_at'>,
  nowMs = Date.now(),
): { open: boolean; reason?: string } {
  const startMs = Date.parse(exam.starts_at);
  const endMs = Date.parse(exam.ends_at);
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return { open: false, reason: 'Jadwal ujian belum dimulai.' };
  }
  if (Number.isFinite(endMs) && nowMs > endMs) {
    return { open: false, reason: 'Jadwal ujian telah berakhir.' };
  }
  return { open: true };
}

/**
 * Security guard: verifies that a downloaded student exam payload contains NO answer keys.
 */
export function assertNoAnswerKeyLeak(payload: unknown): void {
  const forbiddenKeys = new Set([
    'correct_option',
    'correct_answer',
    'answer_key',
    'answer_keys',
    'kunci_jawaban',
  ]);
  const stack: unknown[] = [payload];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (Array.isArray(current)) {
      for (const item of current) stack.push(item);
      continue;
    }
    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      if (forbiddenKeys.has(key.toLowerCase())) {
        throw new Error('Soal tidak dapat dibuka karena datanya tidak sesuai. Hubungi admin ya.');
      }
      if (value && typeof value === 'object') stack.push(value);
    }
  }
}
