/**
 * Memecah string mata pelajaran guru (mendukung 1 mapel maupun beberapa mapel dipisahkan koma,
 * contoh: "Fikih, Praktek Ibadah") menjadi daftar bersih.
 */
export function parseGuruMapelList(rawMapel: string | null | undefined): string[] {
  if (!rawMapel) return [];
  const trimmed = rawMapel.trim();
  if (!trimmed || trimmed === '-') return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of trimmed.split(',')) {
    const clean = part.trim();
    if (!clean || clean === '-') continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

/**
 * Memeriksa apakah suatu target mapel termasuk dalam daftar mapel yang diampu guru.
 */
export function guruOwnsMapel(
  guruMapel: string | null | undefined,
  targetMapel: string | null | undefined,
): boolean {
  const target = (targetMapel ?? '').trim().toLowerCase();
  if (!target) return false;
  const full = (guruMapel ?? '').trim().toLowerCase();
  if (full && full !== '-' && full === target) return true;
  const list = parseGuruMapelList(guruMapel);
  return list.some((item) => item.toLowerCase() === target);
}
