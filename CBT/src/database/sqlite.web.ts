import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Implementasi khusus Web/SSR untuk mencegah Metro membundel `expo-sqlite` (`wa-sqlite.wasm`).
 * Pada Web, seluruh cache ujian lokal dikelola melalui AsyncStorage di `examLocalRepository`.
 */
export async function getLocalDatabase(): Promise<SQLiteDatabase | null> {
  return null;
}

export async function initLocalDatabase(): Promise<void> {
  // Tidak perlu inisialisasi SQLite native di Web.
}
