export type CsvAnswerOption = 'A' | 'B' | 'C' | 'D';

export interface ParsedQuestionDraft {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: CsvAnswerOption;
}

export interface QuestionImportError {
  line: number;
  message: string;
}

export interface QuestionImportResult {
  items: ParsedQuestionDraft[];
  errors: QuestionImportError[];
}

export const QUESTION_CSV_HEADERS = [
  'No',
  'Pertanyaan',
  'Opsi A',
  'Opsi B',
  'Opsi C',
  'Opsi D',
  'Kunci Jawaban',
] as const;

function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",;\n\t]/.test(cleaned)) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

/**
 * Menghasilkan isi file template CSV siap buka di Microsoft Excel / Google Sheets,
 * lengkap dengan kolom Kunci Jawaban (A/B/C/D) dan 3 contoh soal.
 */
export function buildQuestionCsvTemplate(subjectName = 'Umum'): string {
  const mapel = subjectName.trim() || 'Umum';
  const rows: string[][] = [
    [...QUESTION_CSV_HEADERS],
    [
      '1',
      `[${mapel}] Ibu kota negara Indonesia adalah...`,
      'Bandung',
      'Jakarta',
      'Surabaya',
      'Medan',
      'B',
    ],
    [
      '2',
      `[${mapel}] Hasil dari 12 + 8 × 2 adalah...`,
      '28',
      '40',
      '24',
      '32',
      'A',
    ],
    [
      '3',
      `[${mapel}] Contoh pertanyaan dengan tanda koma, seperti ini, tetap aman dibaca.`,
      'Pilihan pertama',
      'Pilihan kedua',
      'Pilihan ketiga (benar)',
      'Pilihan keempat',
      'C',
    ],
  ];

  return rows.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n');
}

/**
 * Mengekspor daftar soal beserta kunci jawaban ke format CSV.
 */
export function exportQuestionsToCsv(
  questions: ReadonlyArray<{
    question_number?: number;
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: CsvAnswerOption;
  }>,
): string {
  const rows: string[][] = [[...QUESTION_CSV_HEADERS]];
  questions.forEach((q, idx) => {
    rows.push([
      String(q.question_number ?? idx + 1),
      q.question_text,
      q.option_a,
      q.option_b,
      q.option_c,
      q.option_d,
      q.correct_option,
    ]);
  });
  return rows.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n');
}

/**
 * Mendeteksi pemisah kolom utama (Tab dari copy-paste Excel/Sheets, titik koma Excel ID, atau koma CSV).
 */
function detectDelimiter(sampleLine: string): '\t' | ';' | ',' {
  let inQuotes = false;
  let tabs = 0;
  let semicolons = 0;
  let commas = 0;

  for (let i = 0; i < sampleLine.length; i++) {
    const ch = sampleLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\t') tabs++;
      else if (ch === ';') semicolons++;
      else if (ch === ',') commas++;
    }
  }

  if (tabs >= 5) return '\t';
  if (semicolons >= 5 && semicolons >= commas) return ';';
  return ',';
}

/**
 * Parser RFC-4180 ringan untuk memecah teks CSV/TSV menjadi baris & kolom,
 * mendukung teks panjang dengan koma atau baris baru di dalam tanda kutip ganda.
 */
function parseDelimitedRows(rawText: string, delimiter: '\t' | ';' | ','): Array<{
  line: number;
  cells: string[];
}> {
  const text = rawText.replace(/^\uFEFF/, '');
  const results: Array<{ line: number; cells: string[] }> = [];

  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let rowStartLine = 1;
  let currentLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') currentLine++;
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentCell.trim().length === 0) {
        currentCell = '';
        inQuotes = true;
      } else {
        currentCell += ch;
      }
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        results.push({ line: rowStartLine, cells: currentRow });
      }
      currentRow = [];
      currentCell = '';
      currentLine++;
      rowStartLine = currentLine;
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      results.push({ line: rowStartLine, cells: currentRow });
    }
  }

  return results;
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.map((c) => c.toLowerCase()).join('|');
  return (
    (joined.includes('pertanyaan') || joined.includes('soal')) &&
    (joined.includes('opsi a') || joined.includes('pilihan a') || joined.includes('kunci'))
  );
}

function normalizeAnswerKey(
  rawKey: string,
  options: Record<CsvAnswerOption, string>,
): CsvAnswerOption | null {
  const cleaned = rawKey.trim();
  if (!cleaned) return null;

  const upper = cleaned.toUpperCase();
  if (upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D') {
    return upper;
  }

  // Format seperti "Opsi A", "Jawaban B", "Kunci: C", "A."
  const prefixed = upper.match(/^(?:OPSI|PILIHAN|JAWABAN|KUNCI)?[\s:.-]*([ABCD])[\s.)]*$/);
  if (prefixed && prefixed[1]) {
    return prefixed[1] as CsvAnswerOption;
  }

  // Format angka 1-4
  if (upper === '1') return 'A';
  if (upper === '2') return 'B';
  if (upper === '3') return 'C';
  if (upper === '4') return 'D';

  // Cocokkan teks persis dengan salah satu opsi
  const lower = cleaned.toLowerCase();
  for (const key of ['A', 'B', 'C', 'D'] as const) {
    if (options[key].trim().toLowerCase() === lower) {
      return key;
    }
  }

  return null;
}

/**
 * Mem-parse teks CSV atau salinan tabel Excel/Google Sheets (TSV) menjadi daftar soal siap simpan.
 * Mendukung 7 kolom (No, Pertanyaan, Opsi A-D, Kunci Jawaban) maupun 6 kolom (tanpa No).
 */
export function parseImportedQuestions(rawText: string): QuestionImportResult {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      items: [],
      errors: [{ line: 1, message: 'Teks soal masih kosong. Tempel data dari Excel, Google Sheets, atau file CSV.' }],
    };
  }

  const firstNonEmptyLine = trimmed.split(/\r?\n/).find((l) => l.trim().length > 0) ?? trimmed;
  const delimiter = detectDelimiter(firstNonEmptyLine);
  const rows = parseDelimitedRows(trimmed, delimiter);

  const items: ParsedQuestionDraft[] = [];
  const errors: QuestionImportError[] = [];

  rows.forEach((row, index) => {
    if (index === 0 && isHeaderRow(row.cells)) {
      return;
    }

    let cells = row.cells;
    // Jika ada 7+ kolom dan kolom pertama angka nomor (atau memang ada header No), lewati kolom pertama
    if (cells.length >= 7) {
      cells = cells.slice(1, 7);
    } else if (cells.length < 6) {
      errors.push({
        line: row.line,
        message: `Kolom kurang lengkap (${cells.length} kolom). Wajib berisi Pertanyaan, Opsi A-D, dan Kunci Jawaban.`,
      });
      return;
    }

    const [questionText, optA, optB, optC, optD, rawKey] = cells;

    if (!questionText) {
      errors.push({ line: row.line, message: 'Teks pertanyaan tidak boleh kosong.' });
      return;
    }
    if (!optA || !optB || !optC || !optD) {
      errors.push({ line: row.line, message: 'Keempat pilihan jawaban (Opsi A, B, C, D) wajib diisi.' });
      return;
    }

    const key = normalizeAnswerKey(rawKey, { A: optA, B: optB, C: optC, D: optD });
    if (!key) {
      errors.push({
        line: row.line,
        message: `Kunci jawaban "${rawKey || '-'}" tidak valid. Isi dengan huruf A, B, C, atau D.`,
      });
      return;
    }

    items.push({
      question_text: questionText,
      option_a: optA,
      option_b: optB,
      option_c: optC,
      option_d: optD,
      correct_option: key,
    });
  });

  return { items, errors };
}
