import type { AnswerOption } from '@/types/educbt';

/**
 * Pure quote-aware CSV parser & builder (zero React Native dependency, fully unit-testable).
 */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

export interface CsvQuestionRow {
  lineNumber: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: AnswerOption;
  points: number;
}

export interface CsvQuestionImportPreview {
  validRows: CsvQuestionRow[];
  errors: Array<{ lineNumber: number; reason: string }>;
}

export function parseQuestionsCsv(csvText: string): CsvQuestionImportPreview {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const validRows: CsvQuestionRow[] = [];
  const errors: Array<{ lineNumber: number; reason: string }> = [];

  lines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    if (idx === 0 && rawLine.toLowerCase().includes('question_text')) {
      return;
    }

    const cols = parseCsvLine(rawLine);
    if (cols.length < 6) {
      errors.push({
        lineNumber,
        reason: 'Kolom kurang dari 6 (question_text,option_a,option_b,option_c,option_d,correct_option[,points]).',
      });
      return;
    }

    const [questionText, optionA, optionB, optionC, optionD, rawKey, rawPoints] = cols;
    const correctOption = rawKey.toUpperCase() as AnswerOption;
    const points = rawPoints ? Number(rawPoints) : 10;

    if (questionText.length < 5) {
      errors.push({ lineNumber, reason: 'Teks soal minimal 5 karakter.' });
      return;
    }
    if (!optionA || !optionB || !optionC || !optionD) {
      errors.push({ lineNumber, reason: 'Opsi A, B, C, dan D wajib diisi.' });
      return;
    }
    if (!['A', 'B', 'C', 'D'].includes(correctOption)) {
      errors.push({ lineNumber, reason: `Kunci jawaban harus A, B, C, atau D (ditemukan: "${rawKey}").` });
      return;
    }
    if (!Number.isFinite(points) || points <= 0 || points > 1000) {
      errors.push({ lineNumber, reason: 'Bobot poin tidak valid (1–1000).' });
      return;
    }

    validRows.push({
      lineNumber,
      questionText,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption,
      points,
    });
  });

  return { validRows, errors };
}
