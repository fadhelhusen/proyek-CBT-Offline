import NetInfo from '@react-native-community/netinfo';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { invokeEdgeFunction } from '@/services/supabase';
import type { LocalAttemptRecord, SubmissionReceipt } from '@/types/educbt';

export interface SyncAttemptOutcome {
  attemptId: string;
  success: boolean;
  receipt?: SubmissionReceipt;
  error?: string;
}

export const syncService = {
  async isOnlineForSync(): Promise<boolean> {
    const state = await NetInfo.fetch();
    return Boolean(state.isConnected && state.isInternetReachable !== false);
  },

  /**
   * Submits a single completed attempt to server Edge Function `submit-exam-attempt`.
   * Idempotent by (attemptId, idempotencyKey). Server calculates score using private answer keys
   * and returns ONLY a receipt (zero numeric score exposed to student).
   */
  async submitSingleAttempt(attemptId: string): Promise<SyncAttemptOutcome> {
    const attempt = await examLocalRepository.getAttemptById(attemptId);
    if (!attempt) {
      return { attemptId, success: false, error: 'Attempt lokal tidak ditemukan.' };
    }

    if (attempt.sync_status === 'SENT' && attempt.receipt_code) {
      return {
        attemptId,
        success: true,
        receipt: {
          receipt_id: attempt.receipt_id ?? '',
          receipt_code: attempt.receipt_code,
          attempt_id: attempt.attempt_id,
          accepted_at: attempt.receipt_accepted_at ?? '',
          status: 'accepted',
          idempotent_replay: true,
        },
      };
    }

    const online = await this.isOnlineForSync();
    if (!online) {
      return {
        attemptId,
        success: false,
        error: 'Koneksi internet belum tersedia. Nyalakan Wi-Fi atau data seluler terlebih dahulu.',
      };
    }

    await examLocalRepository.transitionAttemptStatus({
      attemptId,
      nextStatus: 'SUBMITTING',
      syncStatus: 'SYNCING',
      lastSyncError: null,
    });

    const answers = await examLocalRepository.getAnswersByAttempt(attemptId);
    const violations = await examLocalRepository.getViolationsByAttempt(attemptId);

    const payload = {
      attemptId: attempt.attempt_id,
      schoolId: attempt.school_id,
      examId: attempt.exam_id,
      packageId: attempt.package_id,
      packageVersion: attempt.package_version,
      idempotencyKey: attempt.idempotency_key,
      startedAt: attempt.started_at,
      completedAt: attempt.completed_at,
      answers: answers.map((a) => ({
        question_id: a.question_id,
        selected_option: a.selected_option,
        client_answered_at: a.updated_at,
      })),
      violations: violations.map((v) => {
        let metadata: Record<string, unknown> = {};
        try {
          metadata = JSON.parse(v.metadata_json) as Record<string, unknown>;
        } catch {
          metadata = {};
        }
        return {
          event_type: v.event_type,
          occurred_at_client: v.occurred_at,
          metadata,
        };
      }),
    };

    const { data, error } = await invokeEdgeFunction<SubmissionReceipt>(
      'submit-exam-attempt',
      payload,
      { authenticated: true },
    );

    if (error || !data?.receipt_code) {
      const errorMsg =
        error ?? 'Pengiriman gagal. Jawaban lokal tetap aman dan dapat dicoba ulang.';
      await examLocalRepository.transitionAttemptStatus({
        attemptId,
        nextStatus: 'SYNC_FAILED',
        syncStatus: 'FAILED',
        lastSyncError: errorMsg,
      });
      return { attemptId, success: false, error: errorMsg };
    }

    const finalAttemptStatus =
      data.status === 'review_required' ? 'REVIEW_REQUIRED' : 'EVALUATED';

    await examLocalRepository.transitionAttemptStatus({
      attemptId,
      nextStatus: finalAttemptStatus,
      examUiStatus: 'SELESAI',
      syncStatus: 'SENT',
      receipt: {
        id: data.receipt_id,
        code: data.receipt_code,
        acceptedAt: data.accepted_at,
      },
      lastSyncError: null,
    });

    // FR-SYNC-011: Clean up local question rows after valid server receipt is persisted
    await examLocalRepository.cleanupQuestionsAfterReceipt(attempt.exam_id, attempt.attempt_id);

    return { attemptId, success: true, receipt: data };
  },

  /**
   * FR-SYNC-012: Syncs pending attempts one by one so one item failing never blocks others.
   */
  async syncAllPendingAttempts(): Promise<SyncAttemptOutcome[]> {
    const all = await examLocalRepository.listAllAttempts();
    const pending = all.filter(
      (a: LocalAttemptRecord) =>
        (a.status === 'COMPLETED_LOCAL' || a.status === 'SYNC_FAILED') &&
        a.sync_status !== 'SENT',
    );

    const results: SyncAttemptOutcome[] = [];
    for (const item of pending) {
      const outcome = await this.submitSingleAttempt(item.attempt_id);
      results.push(outcome);
    }
    return results;
  },
};
