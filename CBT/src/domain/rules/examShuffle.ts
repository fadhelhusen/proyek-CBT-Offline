export type ShuffleOptionKey = 'A' | 'B' | 'C' | 'D';

const DISPLAY_LABELS: readonly ShuffleOptionKey[] = ['A', 'B', 'C', 'D'];

export interface ShuffledOptionItem {
  /** Huruf yang ditampilkan di layar siswa (selalu berurutan A, B, C, D) */
  displayLabel: ShuffleOptionKey;
  /** Kunci asli pilihan dari soal ('A' | 'B' | 'C' | 'D') untuk penilaian akurat */
  canonicalKey: ShuffleOptionKey;
  /** Teks pilihan jawaban */
  text: string;
  /** Gambar pilihan jawaban (opsional) */
  image?: string | null;
}

/**
 * Hash FNV-1a 32-bit sederhana untuk mengubah string seed menjadi angka 32-bit.
 */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * PRNG deterministik Mulberry32 berbasis seed.
 */
function createSeededRandom(seed: string): () => number {
  let state = fnv1a32(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher-Yates shuffle deterministik berbasis seed string.
 * Tidak memutasi array input.
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const result = items.slice();
  if (result.length <= 1) return result;
  const rand = createSeededRandom(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Mengacak urutan soal secara deterministik per sesi ujian (attemptId),
 * sehingga setiap siswa mendapat urutan soal unik namun tetap konsisten jika aplikasi dibuka ulang.
 */
export function shuffleQuestionsForAttempt<T extends { question_id: string }>(
  attemptId: string,
  questions: readonly T[],
): T[] {
  const stableSorted = questions
    .slice()
    .sort((a, b) => a.question_id.localeCompare(b.question_id));
  return seededShuffle(stableSorted, `questions:${attemptId}`);
}

/**
 * Mengacak urutan opsi jawaban A/B/C/D untuk setiap soal per sesi ujian (attemptId).
 * Huruf tampilan tetap A, B, C, D secara berurutan sementara `canonicalKey` mempertahankan
 * kunci asli agar pencocokan kunci jawaban di server & lokal 100% akurat.
 */
export function getShuffledOptionsForQuestion(
  attemptId: string,
  question: {
    question_id: string;
    option_a: string;
    option_a_image?: string | null;
    option_b: string;
    option_b_image?: string | null;
    option_c: string;
    option_c_image?: string | null;
    option_d: string;
    option_d_image?: string | null;
  },
): ShuffledOptionItem[] {
  const raw: { canonicalKey: ShuffleOptionKey; text: string; image?: string | null }[] = [
    { canonicalKey: 'A', text: question.option_a, image: question.option_a_image ?? null },
    { canonicalKey: 'B', text: question.option_b, image: question.option_b_image ?? null },
    { canonicalKey: 'C', text: question.option_c, image: question.option_c_image ?? null },
    { canonicalKey: 'D', text: question.option_d, image: question.option_d_image ?? null },
  ];

  const shuffled = seededShuffle(raw, `options:${attemptId}:${question.question_id}`);
  return shuffled.map((item, idx) => ({
    displayLabel: DISPLAY_LABELS[idx] ?? item.canonicalKey,
    canonicalKey: item.canonicalKey,
    text: item.text,
    image: item.image ?? null,
  }));
}
