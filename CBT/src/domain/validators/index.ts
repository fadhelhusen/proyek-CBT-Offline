import type { AnswerOption, LocalExamRecord } from '@/types/educbt';

export function normalizeSchoolCode(value: string): string {
  return value.trim().toUpperCase();
}

export function validateSchoolCode(value: string): string | null {
  const normalized = normalizeSchoolCode(value);
  if (!normalized) return 'Kode sekolah wajib diisi.';
  if (!/^[A-Z0-9-]{4,32}$/.test(normalized)) {
    return 'Kode sekolah harus 4–32 karakter (huruf kapital, angka, atau tanda hubung).';
  }
  return null;
}

export function validateNisn(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'NISN wajib diisi.';
  if (!/^[0-9]{8,20}$/.test(trimmed)) {
    return 'NISN harus berupa 8–20 digit angka.';
  }
  return null;
}

export function validateLoginIdentifier(value: string): string | null {
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return 'NISN atau username wajib diisi.';
  if (!/^[A-Z0-9._@+-]{2,80}$/.test(trimmed)) {
    return 'Format NISN atau username tidak valid.';
  }
  return null;
}

export function validatePassword(value: string, minLen = 1): string | null {
  if (!value) return 'Kata sandi wajib diisi.';
  if (value.length < minLen) return `Kata sandi minimal ${minLen} karakter.`;
  if (value.length > 128) return 'Kata sandi terlalu panjang.';
  return null;
}

export interface CsvUserRow {
  lineNumber: number;
  fullName: string;
  role: 'student' | 'teacher';
  loginIdentifier: string;
  nisn: string | null;
  temporaryPassword: string;
}

export interface CsvParseError {
  lineNumber: number;
  rawLine: string;
  reason: string;
}

export interface CsvImportPreview {
  validRows: CsvUserRow[];
  errors: CsvParseError[];
}

/**
 * Parses and validates CSV user import (FR-OPS-003):
 * Expected columns: full_name,role,login_identifier,nisn,temporary_password
 * Detects format violations and duplicate identifiers before provisioning.
 */
export function parseUsersCsv(csvText: string): CsvImportPreview {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const validRows: CsvUserRow[] = [];
  const errors: CsvParseError[] = [];
  const seenIdentifiers = new Set<string>();

  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    // Skip header line
    if (
      index === 0 &&
      rawLine.toLowerCase().includes('full_name') &&
      rawLine.toLowerCase().includes('role')
    ) {
      return;
    }

    const parts = rawLine.split(',').map((p) => p.trim());
    if (parts.length < 5) {
      errors.push({
        lineNumber,
        rawLine,
        reason: 'Kolom kurang dari 5 (format: nama,role,identifier,nisn,password).',
      });
      return;
    }

    const [fullName, rawRole, rawIdentifier, rawNisn, temporaryPassword] = parts;
    const role = rawRole.toLowerCase();
    const loginIdentifier = rawIdentifier.toUpperCase();
    const nisn = rawNisn ? rawNisn : null;

    if (fullName.length < 2 || fullName.length > 150) {
      errors.push({ lineNumber, rawLine, reason: 'Nama lengkap harus 2–150 karakter.' });
      return;
    }

    if (role !== 'student' && role !== 'teacher') {
      errors.push({ lineNumber, rawLine, reason: 'Role harus "student" atau "teacher".' });
      return;
    }

    if (seenIdentifiers.has(loginIdentifier)) {
      errors.push({
        lineNumber,
        rawLine,
        reason: `Identifier duplikat dalam file CSV: ${loginIdentifier}.`,
      });
      return;
    }

    if (role === 'student') {
      if (!nisn || !/^[0-9]{8,20}$/.test(nisn) || loginIdentifier !== nisn) {
        errors.push({
          lineNumber,
          rawLine,
          reason: 'Untuk siswa, identifier dan NISN harus sama (8–20 digit angka).',
        });
        return;
      }
    } else if (nisn !== null) {
      errors.push({
        lineNumber,
        rawLine,
        reason: 'Kolom NISN harus dikosongkan untuk akun guru.',
      });
      return;
    }

    if (temporaryPassword.length < 8) {
      errors.push({
        lineNumber,
        rawLine,
        reason: 'Password sementara minimal 8 karakter.',
      });
      return;
    }

    seenIdentifiers.add(loginIdentifier);
    validRows.push({
      lineNumber,
      fullName,
      role,
      loginIdentifier,
      nisn: role === 'student' ? nisn : null,
      temporaryPassword,
    });
  });

  return { validRows, errors };
}

export function validateQuestionInput(input: {
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: AnswerOption | '';
}): string | null {
  if (input.questionText.trim().length < 5) return 'Teks soal minimal 5 karakter.';
  if (!input.optionA.trim() || !input.optionB.trim() || !input.optionC.trim() || !input.optionD.trim()) {
    return 'Seluruh pilihan jawaban A, B, C, dan D wajib diisi.';
  }
  if (!['A', 'B', 'C', 'D'].includes(input.correctOption)) {
    return 'Pilih kunci jawaban yang benar (A, B, C, atau D).';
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
 * Strict security check (ADR-06 / NFR-SEC-003): verifies that a downloaded exam package
 * payload contains NO answer key fields before persisting locally.
 */
export function assertNoAnswerKeyLeak(payload: unknown): void {
  const forbiddenKeys = new Set(['correct_option', 'correct_answer', 'answer_key', 'answer_keys']);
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
        throw new Error(`Pelanggaran keamanan paket: ditemukan field terlarang "${key}".`);
      }
      if (value && typeof value === 'object') stack.push(value);
    }
  }
}
