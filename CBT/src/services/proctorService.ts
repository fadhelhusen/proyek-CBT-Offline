import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import * as ScreenCapture from 'expo-screen-capture';
import { Platform } from 'react-native';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import {
  getLocalDateKey,
  normalizeExamAccessToken,
  normalizeProctorToken,
  validateExamAccessTokenFormat,
  validateUnlockTokenFormat,
  verifyDailyStudentUnlockToken,
  verifyExamAccessTokenHashOffline,
  verifyProctorTokenHashOffline,
  type OfflineTokenVerificationResult,
} from '@/domain/rules/proctorToken';
import { randomUuid, sha256Hex } from '@/utils/sha256';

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
      message: 'Mode Pesawat aktif. Kamu siap lanjut ke langkah berikutnya!',
    };
  }

  return {
    isOfflineReady: false,
    connectionType: connType,
    isConnected,
    isInternetReachable,
    message:
      'Internet masih menyala. Aktifkan Mode Pesawat dan matikan Wi-Fi dulu ya.',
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
   * Hash SHA-256 untuk Token Soal (6 huruf kapital + angka, misal KL7H55).
   */
  hashAccessTokenSync(rawToken: string): string {
    return sha256Hex(normalizeExamAccessToken(rawToken));
  },

  /**
   * Hash SHA-256 untuk Token Sesi Kunci (6 digit angka saja, misal 482910).
   */
  hashUnlockTokenSync(rawToken: string): string {
    return sha256Hex(normalizeProctorToken(rawToken));
  },

  async verifyExamAccessTokenOffline(params: {
    examId: string;
    rawToken: string;
  }): Promise<{ valid: boolean; reason?: string }> {
    const exam = await examLocalRepository.getLocalExam(params.examId);
    if (!exam) {
      return { valid: false, reason: 'Soal belum tersimpan di HP ini. Siapkan soalnya dulu ya.' };
    }
    if (!exam.access_token_hash) {
      return { valid: true };
    }
    const formatErr = validateExamAccessTokenFormat(params.rawToken);
    if (formatErr) {
      return { valid: false, reason: formatErr };
    }
    const candidateHash = this.hashAccessTokenSync(params.rawToken);
    return verifyExamAccessTokenHashOffline({
      candidateHash,
      expectedHash: exam.access_token_hash,
    });
  },

  async verifyUnlockTokenOffline(params: {
    examId: string;
    attemptId: string;
    rawToken: string;
    studentName?: string | null;
    failedAttempts?: number;
  }): Promise<OfflineTokenVerificationResult> {
    const formatErr = validateUnlockTokenFormat(params.rawToken);
    if (formatErr) {
      return { valid: false, reason: formatErr };
    }

    // 1) Utama: Kode Pembuka Harian unik berdasarkan nama peserta (reset otomatis setiap 24 jam,
    //    bisa dipakai berulang sepanjang hari ini tanpa hangus setelah 1x pakai, 100% jalan offline).
    if (params.studentName && params.studentName.trim()) {
      const dailyResult = verifyDailyStudentUnlockToken({
        rawToken: params.rawToken,
        studentName: params.studentName,
      });

      if (dailyResult.valid) {
        await examLocalRepository.addViolationLog({
          id: randomUuid(),
          attempt_id: params.attemptId,
          event_type: 'SESSION_UNLOCKED',
          occurred_at: new Date().toISOString(),
          metadata_json: JSON.stringify({
            mode: 'daily_student_key',
            date: getLocalDateKey(),
            student_name: params.studentName.trim(),
          }),
          sync_status: 'PENDING',
        });
        return dailyResult;
      }

      // Cek fallback token manual yang belum kedaluwarsa (jika ada), tanpa menghanguskan jika masih berlaku hari ini
      const candidateHash = this.hashUnlockTokenSync(params.rawToken);
      const storedTokens = await examLocalRepository.getProctorTokensByExam(params.examId);
      const fallbackActive = storedTokens.find(
        (t) =>
          (t.exam_id === params.examId || t.exam_id === '*') &&
          t.token_hash.toLowerCase() === candidateHash.toLowerCase() &&
          Date.parse(t.expires_at) > Date.now(),
      );

      if (fallbackActive) {
        await examLocalRepository.addViolationLog({
          id: randomUuid(),
          attempt_id: params.attemptId,
          event_type: 'SESSION_UNLOCKED',
          occurred_at: new Date().toISOString(),
          metadata_json: JSON.stringify({ token_jti: fallbackActive.token_jti }),
          sync_status: 'PENDING',
        });
        return { valid: true, matchedJti: fallbackActive.token_jti };
      }

      return dailyResult;
    }

    // 2) Fallback bila nama peserta tidak tersedia
    const candidateHash = this.hashUnlockTokenSync(params.rawToken);
    const storedTokens = await examLocalRepository.getProctorTokensByExam(params.examId);
    const result = verifyProctorTokenHashOffline({
      candidateHash,
      examId: params.examId,
      storedTokens,
      failedAttempts: params.failedAttempts ?? 0,
    });

    if (result.valid && result.matchedJti) {
      await examLocalRepository.addViolationLog({
        id: randomUuid(),
        attempt_id: params.attemptId,
        event_type: 'SESSION_UNLOCKED',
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
      await ScreenCapture.preventScreenCaptureAsync('cbt-exam-room');
      return true;
    } catch {
      return false;
    }
  },

  async disableScreenProtection(): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      await ScreenCapture.allowScreenCaptureAsync('cbt-exam-room');
    } catch {
      // Ignore
    }
  },
};
