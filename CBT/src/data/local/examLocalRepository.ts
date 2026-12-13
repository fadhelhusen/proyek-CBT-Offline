import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { getLocalDatabase } from '@/database/sqlite';
import { assertAttemptTransition } from '@/domain/state-machines/attemptStateMachine';
import { assertNoAnswerKeyLeak } from '@/domain/validators';
import type {
  AnswerOption,
  AttemptStatus,
  LocalAnswerRecord,
  LocalAttemptRecord,
  LocalExamRecord,
  LocalProctorTokenHashRecord,
  LocalQuestionRecord,
  LocalSyncQueueRecord,
  LocalViolationLogRecord,
  StudentExamUiStatus,
} from '@/types/educbt';

const WEB_STORE_KEY = 'educbt_web_local_db_v1';

interface WebLocalStore {
  profile: LocalProfileCache | null;
  exams: Record<string, LocalExamRecord>;
  questions: Record<string, LocalQuestionRecord[]>;
  attempts: Record<string, LocalAttemptRecord>;
  answers: Record<string, LocalAnswerRecord[]>;
  violations: Record<string, LocalViolationLogRecord[]>;
  syncQueue: Record<string, LocalSyncQueueRecord>;
  proctorTokens: Record<string, LocalProctorTokenHashRecord[]>;
}

export interface LocalProfileCache {
  user_id: string;
  school_id: string;
  school_code: string;
  school_name: string;
  nisn: string | null;
  full_name: string;
  role: string;
  face_enrollment_status: string;
  synced_at: string;
}

const emptyWebStore = (): WebLocalStore => ({
  profile: null,
  exams: {},
  questions: {},
  attempts: {},
  answers: {},
  violations: {},
  syncQueue: {},
  proctorTokens: {},
});

async function readWebStore(): Promise<WebLocalStore> {
  const raw = await AsyncStorage.getItem(WEB_STORE_KEY);
  if (!raw) return emptyWebStore();
  try {
    return { ...emptyWebStore(), ...JSON.parse(raw) };
  } catch {
    return emptyWebStore();
  }
}

async function writeWebStore(store: WebLocalStore): Promise<void> {
  await AsyncStorage.setItem(WEB_STORE_KEY, JSON.stringify(store));
}

export const examLocalRepository = {
  async saveProfileCache(profile: LocalProfileCache): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      store.profile = profile;
      await writeWebStore(store);
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    await db.runAsync(
      `INSERT OR REPLACE INTO local_profile
        (user_id, school_id, school_code, school_name, nisn, full_name, role, face_enrollment_status, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        profile.user_id,
        profile.school_id,
        profile.school_code,
        profile.school_name,
        profile.nisn,
        profile.full_name,
        profile.role,
        profile.face_enrollment_status,
        profile.synced_at,
      ],
    );
  },

  async getProfileCache(): Promise<LocalProfileCache | null> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.profile;
    }
    const db = await getLocalDatabase();
    if (!db) return null;
    return (await db.getFirstAsync<LocalProfileCache>(`SELECT * FROM local_profile LIMIT 1`)) ?? null;
  },

  async saveDownloadedExamPackage(params: {
    exam: LocalExamRecord;
    questions: LocalQuestionRecord[];
    proctorTokens: LocalProctorTokenHashRecord[];
  }): Promise<void> {
    // Enforce ADR-06: verify zero answer keys in local payload before writing
    assertNoAnswerKeyLeak(params.questions);

    if (Platform.OS === 'web') {
      const store = await readWebStore();
      store.exams[params.exam.exam_id] = params.exam;
      store.questions[params.exam.exam_id] = [...params.questions].sort(
        (a, b) => a.question_number - b.question_number,
      );
      store.proctorTokens[params.exam.exam_id] = params.proctorTokens;
      await writeWebStore(store);
      return;
    }

    const db = await getLocalDatabase();
    if (!db) return;

    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT OR REPLACE INTO local_exams
          (exam_id, school_id, package_id, package_version, manifest_hash, access_token_hash, access_token_hint,
           title, subject_name, instructions, duration_seconds, question_count, starts_at, ends_at, status, downloaded_at, needs_update)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          params.exam.exam_id,
          params.exam.school_id,
          params.exam.package_id,
          params.exam.package_version,
          params.exam.manifest_hash,
          params.exam.access_token_hash,
          params.exam.access_token_hint,
          params.exam.title,
          params.exam.subject_name,
          params.exam.instructions,
          params.exam.duration_seconds,
          params.exam.question_count,
          params.exam.starts_at,
          params.exam.ends_at,
          params.exam.status,
          params.exam.downloaded_at,
          params.exam.needs_update,
        ],
      );

      await txn.runAsync(`DELETE FROM local_questions WHERE exam_id = ?`, [params.exam.exam_id]);
      for (const q of params.questions) {
        await txn.runAsync(
          `INSERT INTO local_questions
            (question_id, exam_id, package_id, question_number, question_text,
             option_a, option_b, option_c, option_d, media_local_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            q.question_id,
            q.exam_id,
            q.package_id,
            q.question_number,
            q.question_text,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,
            q.media_local_path,
          ],
        );
      }

      await txn.runAsync(`DELETE FROM local_proctor_tokens WHERE exam_id = ? AND used_locally = 0`, [
        params.exam.exam_id,
      ]);
      for (const t of params.proctorTokens) {
        await txn.runAsync(
          `INSERT OR IGNORE INTO local_proctor_tokens
            (token_jti, exam_id, token_hash, expires_at, used_locally)
           VALUES (?, ?, ?, ?, ?)`,
          [t.token_jti, t.exam_id, t.token_hash, t.expires_at, t.used_locally],
        );
      }

      await txn.runAsync(
        `INSERT OR REPLACE INTO local_package_files (id, exam_id, file_path, checksum, download_status)
         VALUES (?, ?, ?, ?, 'VERIFIED')`,
        [
          `${params.exam.exam_id}:${params.exam.package_id}`,
          params.exam.exam_id,
          `sqlite://local_questions/${params.exam.exam_id}`,
          params.exam.manifest_hash,
        ],
      );
    });
  },

  async listLocalExams(): Promise<LocalExamRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return Object.values(store.exams);
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalExamRecord>(`SELECT * FROM local_exams ORDER BY starts_at ASC`);
  },

  async getLocalExam(examId: string): Promise<LocalExamRecord | null> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.exams[examId] ?? null;
    }
    const db = await getLocalDatabase();
    if (!db) return null;
    return (
      (await db.getFirstAsync<LocalExamRecord>(`SELECT * FROM local_exams WHERE exam_id = ?`, [
        examId,
      ])) ?? null
    );
  },

  async updateLocalExamStatus(
    examId: string,
    status: StudentExamUiStatus,
    needsUpdate?: number,
  ): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      if (store.exams[examId]) {
        store.exams[examId].status = status;
        if (needsUpdate !== undefined) store.exams[examId].needs_update = needsUpdate;
        await writeWebStore(store);
      }
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    if (needsUpdate !== undefined) {
      await db.runAsync(`UPDATE local_exams SET status = ?, needs_update = ? WHERE exam_id = ?`, [
        status,
        needsUpdate,
        examId,
      ]);
    } else {
      await db.runAsync(`UPDATE local_exams SET status = ? WHERE exam_id = ?`, [status, examId]);
    }
  },

  async getExamQuestions(examId: string): Promise<LocalQuestionRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.questions[examId] ?? [];
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalQuestionRecord>(
      `SELECT * FROM local_questions WHERE exam_id = ? ORDER BY question_number ASC`,
      [examId],
    );
  },

  async getAttemptByExamId(examId: string): Promise<LocalAttemptRecord | null> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return Object.values(store.attempts).find((a) => a.exam_id === examId) ?? null;
    }
    const db = await getLocalDatabase();
    if (!db) return null;
    return (
      (await db.getFirstAsync<LocalAttemptRecord>(
        `SELECT * FROM local_attempts WHERE exam_id = ? ORDER BY started_at DESC LIMIT 1`,
        [examId],
      )) ?? null
    );
  },

  async getAttemptById(attemptId: string): Promise<LocalAttemptRecord | null> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.attempts[attemptId] ?? null;
    }
    const db = await getLocalDatabase();
    if (!db) return null;
    return (
      (await db.getFirstAsync<LocalAttemptRecord>(
        `SELECT * FROM local_attempts WHERE attempt_id = ?`,
        [attemptId],
      )) ?? null
    );
  },

  async listAllAttempts(): Promise<LocalAttemptRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return Object.values(store.attempts).sort((a, b) =>
        (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? ''),
      );
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalAttemptRecord>(
      `SELECT * FROM local_attempts ORDER BY COALESCE(completed_at, started_at) DESC`,
    );
  },

  async createOrResumeAttempt(attempt: LocalAttemptRecord): Promise<LocalAttemptRecord> {
    const existing = await this.getAttemptByExamId(attempt.exam_id);
    if (existing) return existing;

    if (Platform.OS === 'web') {
      const store = await readWebStore();
      store.attempts[attempt.attempt_id] = attempt;
      if (store.exams[attempt.exam_id]) {
        store.exams[attempt.exam_id].status = 'SEDANG_DIKERJAKAN';
      }
      await writeWebStore(store);
      return attempt;
    }

    const db = await getLocalDatabase();
    if (!db) return attempt;

    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT INTO local_attempts
          (attempt_id, exam_id, school_id, package_id, package_version, idempotency_key, status,
           started_at, remaining_seconds, last_checkpoint_at, current_question_index, completed_at,
           sync_status, receipt_id, receipt_code, receipt_accepted_at, last_sync_error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          attempt.attempt_id,
          attempt.exam_id,
          attempt.school_id,
          attempt.package_id,
          attempt.package_version,
          attempt.idempotency_key,
          attempt.status,
          attempt.started_at,
          attempt.remaining_seconds,
          attempt.last_checkpoint_at,
          attempt.current_question_index,
          attempt.completed_at,
          attempt.sync_status,
          attempt.receipt_id,
          attempt.receipt_code,
          attempt.receipt_accepted_at,
          attempt.last_sync_error,
        ],
      );
      await txn.runAsync(`UPDATE local_exams SET status = 'SEDANG_DIKERJAKAN' WHERE exam_id = ?`, [
        attempt.exam_id,
      ]);
    });

    return attempt;
  },

  async updateAttemptCheckpoint(params: {
    attemptId: string;
    remainingSeconds: number;
    currentQuestionIndex: number;
    checkpointAt: string;
  }): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      const att = store.attempts[params.attemptId];
      if (att) {
        att.remaining_seconds = Math.max(0, params.remainingSeconds);
        att.current_question_index = params.currentQuestionIndex;
        att.last_checkpoint_at = params.checkpointAt;
        await writeWebStore(store);
      }
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    await db.runAsync(
      `UPDATE local_attempts
       SET remaining_seconds = ?, current_question_index = ?, last_checkpoint_at = ?
       WHERE attempt_id = ?`,
      [
        Math.max(0, params.remainingSeconds),
        params.currentQuestionIndex,
        params.checkpointAt,
        params.attemptId,
      ],
    );
  },

  async transitionAttemptStatus(params: {
    attemptId: string;
    nextStatus: AttemptStatus;
    examUiStatus?: StudentExamUiStatus;
    completedAt?: string;
    syncStatus?: LocalAttemptRecord['sync_status'];
    receipt?: { id: string; code: string; acceptedAt: string };
    lastSyncError?: string | null;
  }): Promise<LocalAttemptRecord> {
    const current = await this.getAttemptById(params.attemptId);
    if (!current) throw new Error('Attempt lokal tidak ditemukan.');

    assertAttemptTransition(current.status, params.nextStatus);

    const updated: LocalAttemptRecord = {
      ...current,
      status: params.nextStatus,
      completed_at: params.completedAt ?? current.completed_at,
      sync_status: params.syncStatus ?? current.sync_status,
      receipt_id: params.receipt?.id ?? current.receipt_id,
      receipt_code: params.receipt?.code ?? current.receipt_code,
      receipt_accepted_at: params.receipt?.acceptedAt ?? current.receipt_accepted_at,
      last_sync_error:
        params.lastSyncError !== undefined ? params.lastSyncError : current.last_sync_error,
    };

    if (Platform.OS === 'web') {
      const store = await readWebStore();
      store.attempts[updated.attempt_id] = updated;
      if (params.examUiStatus && store.exams[updated.exam_id]) {
        store.exams[updated.exam_id].status = params.examUiStatus;
      }
      if (params.nextStatus === 'COMPLETED_LOCAL') {
        const now = new Date().toISOString();
        store.syncQueue[updated.attempt_id] = {
          id: updated.attempt_id,
          entity_type: 'EXAM_ATTEMPT',
          entity_id: updated.attempt_id,
          idempotency_key: updated.idempotency_key,
          status: 'PENDING',
          retry_count: 0,
          last_error: null,
          created_at: now,
          updated_at: now,
        };
      }
      await writeWebStore(store);
      return updated;
    }

    const db = await getLocalDatabase();
    if (!db) return updated;

    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `UPDATE local_attempts
         SET status = ?, completed_at = ?, sync_status = ?,
             receipt_id = ?, receipt_code = ?, receipt_accepted_at = ?, last_sync_error = ?
         WHERE attempt_id = ?`,
        [
          updated.status,
          updated.completed_at,
          updated.sync_status,
          updated.receipt_id,
          updated.receipt_code,
          updated.receipt_accepted_at,
          updated.last_sync_error,
          updated.attempt_id,
        ],
      );

      if (params.examUiStatus) {
        await txn.runAsync(`UPDATE local_exams SET status = ? WHERE exam_id = ?`, [
          params.examUiStatus,
          updated.exam_id,
        ]);
      }

      if (params.nextStatus === 'COMPLETED_LOCAL') {
        const now = new Date().toISOString();
        await txn.runAsync(
          `INSERT OR IGNORE INTO local_sync_queue
            (id, entity_type, entity_id, idempotency_key, status, retry_count, last_error, created_at, updated_at)
           VALUES (?, 'EXAM_ATTEMPT', ?, ?, 'PENDING', 0, NULL, ?, ?)`,
          [updated.attempt_id, updated.attempt_id, updated.idempotency_key, now, now],
        );
      } else if (params.syncStatus) {
        await txn.runAsync(
          `UPDATE local_sync_queue
           SET status = ?, last_error = ?, retry_count = retry_count + ?, updated_at = ?
           WHERE entity_id = ?`,
          [
            params.syncStatus,
            updated.last_sync_error,
            params.syncStatus === 'FAILED' ? 1 : 0,
            new Date().toISOString(),
            updated.attempt_id,
          ],
        );
      }
    });

    return updated;
  },

  async saveAnswer(params: {
    attemptId: string;
    questionId: string;
    selectedOption: AnswerOption | null;
    isDoubtful: boolean;
  }): Promise<LocalAnswerRecord> {
    const record: LocalAnswerRecord = {
      id: `${params.attemptId}:${params.questionId}`,
      attempt_id: params.attemptId,
      question_id: params.questionId,
      selected_option: params.selectedOption,
      is_doubtful: params.isDoubtful ? 1 : 0,
      updated_at: new Date().toISOString(),
    };

    if (Platform.OS === 'web') {
      const store = await readWebStore();
      const list = store.answers[params.attemptId] ?? [];
      const idx = list.findIndex((a) => a.question_id === params.questionId);
      if (idx >= 0) list[idx] = record;
      else list.push(record);
      store.answers[params.attemptId] = list;
      await writeWebStore(store);
      return record;
    }

    const db = await getLocalDatabase();
    if (!db) return record;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT OR REPLACE INTO local_answers
          (id, attempt_id, question_id, selected_option, is_doubtful, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.attempt_id,
          record.question_id,
          record.selected_option,
          record.is_doubtful,
          record.updated_at,
        ],
      );
    });
    return record;
  },

  async getAnswersByAttempt(attemptId: string): Promise<LocalAnswerRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.answers[attemptId] ?? [];
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalAnswerRecord>(
      `SELECT * FROM local_answers WHERE attempt_id = ?`,
      [attemptId],
    );
  },

  async addViolationLog(log: LocalViolationLogRecord): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      const list = store.violations[log.attempt_id] ?? [];
      list.push(log);
      store.violations[log.attempt_id] = list;
      await writeWebStore(store);
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    await db.runAsync(
      `INSERT INTO local_violation_logs (id, attempt_id, event_type, occurred_at, metadata_json, sync_status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [log.id, log.attempt_id, log.event_type, log.occurred_at, log.metadata_json, log.sync_status],
    );
  },

  async getViolationsByAttempt(attemptId: string): Promise<LocalViolationLogRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return store.violations[attemptId] ?? [];
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalViolationLogRecord>(
      `SELECT * FROM local_violation_logs WHERE attempt_id = ? ORDER BY occurred_at ASC`,
      [attemptId],
    );
  },

  async saveProctorTokenHashes(examId: string, tokens: LocalProctorTokenHashRecord[]): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      const existing = store.proctorTokens[examId] ?? [];
      const usedSet = new Set(existing.filter((t) => t.used_locally === 1).map((t) => t.token_jti));
      store.proctorTokens[examId] = tokens.map((t) => ({
        ...t,
        used_locally: usedSet.has(t.token_jti) ? 1 : t.used_locally,
      }));
      await writeWebStore(store);
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `DELETE FROM local_proctor_tokens WHERE (exam_id = ? OR exam_id = '*') AND used_locally = 0`,
        [examId],
      );
      for (const t of tokens) {
        await txn.runAsync(
          `INSERT OR IGNORE INTO local_proctor_tokens
            (token_jti, exam_id, token_hash, expires_at, used_locally)
           VALUES (?, ?, ?, ?, ?)`,
          [t.token_jti, t.exam_id, t.token_hash, t.expires_at, t.used_locally],
        );
      }
    });
  },

  async getProctorTokensByExam(examId: string): Promise<LocalProctorTokenHashRecord[]> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      return [...(store.proctorTokens[examId] ?? []), ...(store.proctorTokens['*'] ?? [])];
    }
    const db = await getLocalDatabase();
    if (!db) return [];
    return db.getAllAsync<LocalProctorTokenHashRecord>(
      `SELECT * FROM local_proctor_tokens WHERE exam_id = ? OR exam_id = '*'`,
      [examId],
    );
  },

  async markProctorTokenUsedLocally(tokenJti: string, examId: string): Promise<void> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      for (const bucketKey of [examId, '*']) {
        const list = store.proctorTokens[bucketKey] ?? [];
        const item = list.find((t) => t.token_jti === tokenJti);
        if (item) {
          item.used_locally = 1;
        }
      }
      await writeWebStore(store);
      return;
    }
    const db = await getLocalDatabase();
    if (!db) return;
    await db.runAsync(`UPDATE local_proctor_tokens SET used_locally = 1 WHERE token_jti = ?`, [
      tokenJti,
    ]);
  },

  /**
   * FR-SYNC-011: Cleans up local question rows after a valid server receipt is persisted,
   * while retaining attempt metadata and receipt for student verification.
   */
  async cleanupQuestionsAfterReceipt(examId: string, attemptId: string): Promise<void> {
    const attempt = await this.getAttemptById(attemptId);
    if (!attempt || !attempt.receipt_code || attempt.sync_status !== 'SENT') {
      return; // Safety guard: never clean up before receipt is confirmed!
    }

    if (Platform.OS === 'web') {
      const store = await readWebStore();
      delete store.questions[examId];
      await writeWebStore(store);
      return;
    }

    const db = await getLocalDatabase();
    if (!db) return;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(`DELETE FROM local_questions WHERE exam_id = ?`, [examId]);
      await txn.runAsync(
        `UPDATE local_violation_logs SET sync_status = 'SENT' WHERE attempt_id = ?`,
        [attemptId],
      );
    });
  },

  /**
   * Wipes local attempt, answers, violation logs, and sync queue for an exam after
   * a School Operator reset, restoring exam status so the student can retake cleanly.
   */
  async resetLocalExamAttempt(examId: string): Promise<boolean> {
    if (Platform.OS === 'web') {
      const store = await readWebStore();
      const targetIds = Object.values(store.attempts)
        .filter((a) => a.exam_id === examId)
        .map((a) => a.attempt_id);
      if (targetIds.length === 0) return false;

      for (const attId of targetIds) {
        delete store.attempts[attId];
        delete store.answers[attId];
        delete store.violations[attId];
        delete store.syncQueue[attId];
      }

      if (store.exams[examId]) {
        const hasQuestions = (store.questions[examId]?.length ?? 0) > 0;
        store.exams[examId].status = hasQuestions ? 'SIAP_DIKERJAKAN' : 'BELUM_DIUNDUH';
        if (!hasQuestions) {
          store.exams[examId].downloaded_at = null;
        }
      }
      await writeWebStore(store);
      return true;
    }

    const db = await getLocalDatabase();
    if (!db) return false;

    const attempts = await db.getAllAsync<{ attempt_id: string }>(
      `SELECT attempt_id FROM local_attempts WHERE exam_id = ?`,
      [examId],
    );
    if (attempts.length === 0) return false;

    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const row of attempts) {
        await txn.runAsync(`DELETE FROM local_answers WHERE attempt_id = ?`, [row.attempt_id]);
        await txn.runAsync(`DELETE FROM local_violation_logs WHERE attempt_id = ?`, [row.attempt_id]);
        await txn.runAsync(`DELETE FROM local_sync_queue WHERE entity_id = ?`, [row.attempt_id]);
        await txn.runAsync(`DELETE FROM local_attempts WHERE attempt_id = ?`, [row.attempt_id]);
      }

      const qCountRow = await txn.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM local_questions WHERE exam_id = ?`,
        [examId],
      );
      const hasQuestions = (qCountRow?.cnt ?? 0) > 0;
      if (hasQuestions) {
        await txn.runAsync(`UPDATE local_exams SET status = 'SIAP_DIKERJAKAN' WHERE exam_id = ?`, [
          examId,
        ]);
      } else {
        await txn.runAsync(
          `UPDATE local_exams SET status = 'BELUM_DIUNDUH', downloaded_at = NULL WHERE exam_id = ?`,
          [examId],
        );
      }
    });

    return true;
  },

  /**
   * Applies server-side School Operator reset signals to local SQLite attempts started
   * at or before each reset timestamp.
   */
  async applyServerExamResets(
    resets: Array<{ exam_id: string; reset_at: string }>,
  ): Promise<string[]> {
    if (!resets || resets.length === 0) return [];
    const clearedExamIds: string[] = [];

    for (const r of resets) {
      const localAttempt = await this.getAttemptByExamId(r.exam_id);
      if (!localAttempt) continue;
      const attemptTime = Date.parse(localAttempt.started_at || localAttempt.completed_at || '');
      const resetTime = Date.parse(r.reset_at);
      if (Number.isFinite(resetTime) && (!Number.isFinite(attemptTime) || attemptTime <= resetTime)) {
        const wiped = await this.resetLocalExamAttempt(r.exam_id);
        if (wiped) clearedExamIds.push(r.exam_id);
      }
    }

    return clearedExamIds;
  },
};
