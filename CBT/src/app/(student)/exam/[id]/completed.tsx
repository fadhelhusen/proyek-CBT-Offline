import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { ExamStepper } from '@/components/exam/ExamStepper';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';

/**
 * FR-SYNC-001 & FR-SYNC-002:
 * Displays completion summary WITHOUT any numeric score, rank, or right/wrong feedback.
 */
export default function ExamCompletedScreen() {
  const theme = useTheme();
  const { id, attemptId } = useLocalSearchParams<{ id: string; attemptId?: string }>();
  const [examTitle, setExamTitle] = useState('Ujian Selesai');
  const [answeredCount, setAnsweredCount] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);

  useEffect(() => {
    (async () => {
      if (!id) return;
      const [exam, attempt] = await Promise.all([
        examLocalRepository.getLocalExam(id),
        attemptId
          ? examLocalRepository.getAttemptById(attemptId)
          : examLocalRepository.getAttemptByExamId(id),
      ]);
      if (exam) {
        setExamTitle(exam.title);
        setTotalQuestions(exam.question_count);
      }
      if (attempt) {
        const ans = await examLocalRepository.getAnswersByAttempt(attempt.attempt_id);
        setAnsweredCount(ans.filter((a) => a.selected_option !== null).length);
      }
    })();
  }, [id, attemptId]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll}>
        <ExamStepper currentStep={5} />
        <Card style={styles.card}>
          <View style={[styles.iconWrap, { backgroundColor: theme.successTint }]}>
            <Ionicons name="checkmark-done" size={40} color={theme.success} />
          </View>

          <StatusBadge label="Menunggu Sinkronisasi" tone="warning" icon="cloud-upload-outline" />

          <ThemedText type="hero" style={styles.title}>
            Ujian Selesai!
          </ThemedText>
          <ThemedText type="subtitle" themeColor="textSecondary" style={styles.center}>
            {examTitle}
          </ThemedText>

          <View style={styles.statsBox}>
            <ThemedText type="small" themeColor="textMuted">
              Ringkasan Penyelesaian Lokal
            </ThemedText>
            <ThemedText type="smallBold" style={styles.mt4}>
              {answeredCount} dari {totalQuestions} soal telah dijawab dan dikunci di perangkat.
            </ThemedText>
          </View>

          <ThemedText type="small" themeColor="textSecondary" style={styles.info}>
            1. Silakan matikan Mode Pesawat dan hubungkan kembali ke Wi-Fi / data seluler.{'\n'}
            2. Buka tab Tugas untuk mengirim jawaban ke server dan menerima Tanda Terima Digital.{'\n'}
            3. Sesuai kebijakan privasi, skor ujian hanya diproses di server untuk Guru dan Sekolah.
          </ThemedText>

          <GradientButton
            text="Buka Tab Tugas & Sinkronisasi"
            icon="cloud-upload-outline"
            onPress={() => router.replace('/(student)/(tabs)/tasks')}
            style={styles.mt18}
          />
          <GradientButton
            text="Kembali ke Home"
            variant="outline"
            onPress={() => router.replace('/(student)/(tabs)')}
            style={styles.mt10}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: { alignItems: 'center', padding: 24 },
  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { marginTop: 14, textAlign: 'center' },
  center: { textAlign: 'center', marginTop: 4 },
  statsBox: { alignItems: 'center', marginTop: 16, marginBottom: 14 },
  info: { textAlign: 'left', alignSelf: 'stretch', lineHeight: 22 },
  mt4: { marginTop: 4 },
  mt10: { marginTop: 10 },
  mt18: { marginTop: 18 },
});
