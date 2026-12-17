import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATION_V1_STATEMENTS, SCHEMA_VERSION } from '@/database/migrations/v1';

let dbPromise: Promise<SQLiteDatabase | null> | null = null;

export async function getLocalDatabase(): Promise<SQLiteDatabase | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  if (!dbPromise) {
    dbPromise = (async () => {
      const SQLite = await import('expo-sqlite');
      const db = await SQLite.openDatabaseAsync('cbt_offline_v1.db');
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

      await db.withExclusiveTransactionAsync(async (txn) => {
        for (const stmt of MIGRATION_V1_STATEMENTS) {
          await txn.execAsync(stmt);
        }
        try {
          await txn.execAsync(`ALTER TABLE local_exams ADD COLUMN kelas TEXT NOT NULL DEFAULT '';`);
        } catch {
          // Column already exists
        }
        await txn.runAsync(
          `INSERT OR REPLACE INTO local_schema_meta (key, value) VALUES ('schema_version', ?)`,
          [String(SCHEMA_VERSION)],
        );
      });

      return db;
    })();
  }

  return dbPromise;
}

export async function initLocalDatabase(): Promise<void> {
  await getLocalDatabase();
}
