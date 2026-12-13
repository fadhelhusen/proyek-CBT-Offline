import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { ExamStepper } from '@/components/exam/ExamStepper';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';
import { proctorService } from '@/services/proctorService';
import { useToast } from '@/stores/ToastContext';
import type { LocalExamRecord } from '@/types/educbt';

/**
 * Lightweight Student Exam Gate:
 * Verifies per-subject Exam Access Token (Token Soal) offline and starts the exam immediately.
 * Face AI verification is handled exclusively by the Proctor/Teacher to keep student entry fast.
 */
export default function StudentExamTokenGateScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [examAccessToken, setExamAccessToken] = useState('');
  const [accessTokenError, setAccessTokenError] = useState('');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (id) {
      examLocalRepository.getLocalExam(id).then(setExam);
    }
  }, [id]);

  async function handleVerifyExamTokenAndStart() {
    if (!id || !exam) return;
    setAccessTokenError('');
    setStarting(true);

    try {
      const tokenRes = await proctorService.verifyExamAccessTokenOffline({
        examId: exam.exam_id,
        rawToken: examAccessToken,
      });
      if (!tokenRes.valid) {
        const msg = tokenRes.reason ?? 'Token soal tidak valid.';
        setAccessTokenError(msg);
        showToast({ tone: 'error', message: msg });
        return;
      }

      const now = new Date().toISOString();
      await examLocalRepository.createOrResumeAttempt({
        attempt_id: Crypto.randomUUID(),
        exam_id: exam.exam_id,
        school_id: exam.school_id,
        package_id: exam.package_id,
        package_version: exam.package_version,
        idempotency_key: Crypto.randomUUID(),
        status: 'IN_PROGRESS',
        started_at: now,
        remaining_seconds: exam.duration_seconds,
        last_checkpoint_at: now,
        current_question_index: 0,
        completed_at: null,
        sync_status: 'PENDING',
        receipt_id: null,
        receipt_code: null,
        receipt_accepted_at: null,
        last_sync_error: null,
      });

      showToast({
        tone: 'success',
        message: `Token soal ${exam.subject_name} valid. Memulai ruang ujian offline...`,
      });

      router.replace({
        pathname: '/(student)/exam/[id]/room',
        params: { id: exam.exam_id },
      });
    } finally {
      setStarting(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
          <ThemedText type="smallBold" style={styles.ml8}>
            Persiapan
          </ThemedText>
        </Pressable>

        <ExamStepper currentStep={3} />

        <ThemedText type="hero">Token Soal Ujian</ThemedText>
        <ThemedText type="small" themeColor="textMuted" style={styles.mt4}>
          {exam?.title ?? 'Ujian'} • {exam?.subject_name ?? '-'}
        </ThemedText>

        <Card style={styles.card}>
          <StatusBadge label="Mode Offline Siap • Validasi Lokal" tone="success" icon="key" />

          <ThemedText type="subtitle" style={styles.mt14}>
            Masukkan Token Soal ({exam?.subject_name ?? '-'})
          </ThemedText>
          <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
            Minta Token Soal mata pelajaran ini dari Pengawas di ruangan. Hint:{' '}
            {exam?.access_token_hint ?? 'Tanpa token khusus'}
          </ThemedText>

          <View style={styles.mt14}>
            <InputField
              label="Token Soal Pelajaran"
              placeholder="Contoh: MTK-2026 / BIN-2026"
              autoCapitalize="characters"
              value={examAccessToken}
              isValid={examAccessToken.trim().length >= 4 && !accessTokenError}
              onChangeText={(v) => {
                setExamAccessToken(v);
                setAccessTokenError('');
              }}
              error={accessTokenError}
            />
          </View>

          <GradientButton
            text="Validasi Token & Mulai Ujian"
            icon="play-outline"
            loading={starting}
            onPress={handleVerifyExamTokenAndStart}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  ml8: { marginLeft: 8 },
  mt4: { marginTop: 4 },
  mt14: { marginTop: 14 },
  card: { marginTop: 14 },
});
