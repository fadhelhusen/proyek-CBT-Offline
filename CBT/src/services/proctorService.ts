import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import * as ScreenCapture from 'expo-screen-capture';
import { Platform } from 'react-native';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import {
  normalizeProctorToken,
  verifyExamAccessTokenHashOffline,
  verifyProctorTokenHashOffline,
  type OfflineTokenVerificationResult,
} from '@/domain/rules/proctorToken';
import { supabase } from '@/services/supabase';
import { sha256Hex } from '@/utils/sha256';

export interface OfflineReadinessReport {
  isOfflineReady: boolean;
  connectionType: string;
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
  message: string;
}

export function evaluateNetInfoForExam(state: NetInfoState): OfflineReadinessReport {
  const connType = state.type ?? 'unknown';
  const isConnected = state.isConnected;
  const isInternetReachable = state.isInternetReachable;

  if (isConnected === false && (connType === 'none' || isInternetReachable === false)) {
    return {
      isOfflineReady: true,
      connectionType: connType,
      isConnected,
      isInternetReachable,
      message: 'Status: Offline Ready. Lanjutkan ke verifikasi wajah & token soal.',
    };
  }

  return {
    isOfflineReady: false,
    connectionType: connType,
    isConnected,
    isInternetReachable,
    message:
      'Jaringan masih aktif. Nonaktifkan Wi-Fi & data seluler, lalu aktifkan Mode Pesawat di Pengaturan Android.',
  };
}

export const proctorService = {
  async checkOfflineReadiness(): Promise<OfflineReadinessReport> {
    const state = await NetInfo.fetch();
    return evaluateNetInfoForExam(state);
  },

  subscribeNetwork(onChange: (report: OfflineReadinessReport) => void): () => void {
    return NetInfo.addEventListener((state) => {
      onChange(evaluateNetInfoForExam(state));
    });
  },

  /**
   * Pure TypeScript SHA-256 — 100% deterministic across Android, iOS, Web HTTPS, and Web HTTP LAN.
   */
  hashTokenSync(rawToken: string): string {
    return sha256Hex(normalizeProctorToken(rawToken));
  },

  async hashProctorToken(rawToken: string): Promise<string> {
    return this.hashTokenSync(rawToken);
  },

  async refreshExamUnlockTokensOnline(schoolId: string, examId: string): Promise<number> {
    const { data, error } = await supabase.rpc('list_exam_proctor_token_hashes', {
      p_school_id: schoolId,
      p_exam_id: examId,
    });
    if (error || !Array.isArray(data)) return 0;

    const mapped = (data as Array<Record<string, unknown>>).map((t) => ({
      token_jti: String(t.token_jti),
      exam_id: examId,
      token_hash: String(t.token_hash).toLowerCase(),
      expires_at: String(t.expires_at),
      used_locally: 0,
    }));

    await examLocalRepository.saveProctorTokenHashes(examId, mapped);
    return mapped.length;
  },

  async verifyExamAccessTokenOffline(params: {
    examId: string;
    rawToken: string;
  }): Promise<{ valid: boolean; reason?: string }> {
    const exam = await examLocalRepository.getLocalExam(params.examId);
    if (!exam) {
      return { valid: false, reason: 'Paket ujian lokal tidak ditemukan.' };
    }
    if (!exam.access_token_hash) {
      return { valid: true };
    }
    const normalized = normalizeProctorToken(params.rawToken);
    if (!normalized) {
      return { valid: false, reason: 'Masukkan Token Soal untuk memulai ujian.' };
    }
    const candidateHash = this.hashTokenSync(normalized);
    return verifyExamAccessTokenHashOffline({
      candidateHash,
      expectedHash: exam.access_token_hash,
    });
  },

  async verifyUnlockTokenOffline(params: {
    examId: string;
    attemptId: string;
    rawToken: string;
    failedAttempts: number;
  }): Promise<OfflineTokenVerificationResult> {
    const normalized = normalizeProctorToken(params.rawToken);
    if (!normalized) {
      return { valid: false, reason: 'Masukkan Token Unlock Sesi dari Operator Sekolah.' };
    }

    const candidateHash = this.hashTokenSync(normalized);
    const storedTokens = await examLocalRepository.getProctorTokensByExam(params.examId);

    const result = verifyProctorTokenHashOffline({
      candidateHash,
      examId: params.examId,
      storedTokens,
      failedAttempts: params.failedAttempts,
    });

    if (result.valid && result.matchedJti) {
      await examLocalRepository.markProctorTokenUsedLocally(result.matchedJti, params.examId);
      await examLocalRepository.addViolationLog({
        id: Crypto.randomUUID(),
        attempt_id: params.attemptId,
        event_type: 'OPERATOR_SESSION_UNLOCKED',
        occurred_at: new Date().toISOString(),
        metadata_json: JSON.stringify({ token_jti: result.matchedJti }),
        sync_status: 'PENDING',
      });
    }

    return result;
  },

  async enableScreenProtection(): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    try {
      await ScreenCapture.preventScreenCaptureAsync('educbt-exam-room');
      return true;
    } catch {
      return false;
    }
  },

  async disableScreenProtection(): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      await ScreenCapture.allowScreenCaptureAsync('educbt-exam-room');
    } catch {
      // Ignore cleanup errors
    }
  },
};
