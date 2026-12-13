import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { ExamStepper } from '@/components/exam/ExamStepper';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Radius } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { checkExamScheduleWindow } from '@/domain/validators';
import { useTheme } from '@/hooks/use-theme';
import { proctorService, type OfflineReadinessReport } from '@/services/proctorService';
import { useToast } from '@/stores/ToastContext';
import type { LocalExamRecord } from '@/types/educbt';

export default function ExamPrepareScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [questionCount, setQuestionCount] = useState(0);
  const [netReport, setNetReport] = useState<OfflineReadinessReport | null>(null);
  const [loading, setLoading] = useState(true);

  const recheckAll = useCallback(async () => {
    if (!id) return;
    const [loc, qs, report] = await Promise.all([
      examLocalRepository.getLocalExam(id),
      examLocalRepository.getExamQuestions(id),
      proctorService.checkOfflineReadiness(),
    ]);
    setExam(loc);
    setQuestionCount(qs.length);
    setNetReport(report);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    recheckAll();
    const unsub = proctorService.subscribeNetwork((report) => {
      setNetReport(report);
    });
    return unsub;
  }, [recheckAll]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
        <ScreenBackground />
        <View style={styles.p20}>
          <StateView mode="loading" title="Memeriksa kesiapan perangkat..." />
        </View>
      </SafeAreaView>
    );
  }

  if (!exam || questionCount === 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
        <ScreenBackground />
        <View style={styles.p20}>
          <StateView
            mode="error"
            title="Paket ujian belum siap"
            description="Kembali ke detail ujian untuk mengunduh paket terlebih dahulu."
            actionLabel="Kembali"
            onAction={() => router.back()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const scheduleCheck = checkExamScheduleWindow(exam);
  const packageOk = questionCount > 0 && exam.needs_update === 0;
  const offlineOk = Boolean(netReport?.isOfflineReady);
  const canProceed = scheduleCheck.open && packageOk && offlineOk;

  const blockers: string[] = [];
  if (!packageOk) blockers.push('Paket soal perlu diperbarui');
  if (!scheduleCheck.open) blockers.push(scheduleCheck.reason ?? 'Di luar jadwal ujian');
  if (!offlineOk) blockers.push('Koneksi Wi-Fi / Data masih aktif (aktifkan Mode Pesawat)');

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
          <ThemedText type="smallBold" style={styles.ml8}>
            Detail Ujian
          </ThemedText>
        </Pressable>

        <ExamStepper currentStep={2} />

        <ThemedText type="hero">Persiapan Ujian</ThemedText>
        <ThemedText type="small" themeColor="textMuted" style={styles.mt4}>
          {exam.title} • {exam.subject_name}
        </ThemedText>

        {/* Network Guard Card (FR-OFF-001..003) */}
        <Card style={[styles.card, { borderColor: offlineOk ? theme.success : theme.danger }]}>
          <View style={styles.rowBetween}>
            <ThemedText type="subtitle">1. Pemeriksaan Jaringan</ThemedText>
            <StatusBadge
              label={offlineOk ? 'Offline Aman' : 'Jaringan Aktif'}
              tone={offlineOk ? 'success' : 'danger'}
              icon={offlineOk ? 'airplane' : 'wifi'}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.mt8}>
            {netReport?.message}
          </ThemedText>
          {!offlineOk && (
            <View style={[styles.instructionBox, { backgroundColor: theme.warningTint }]}>
              <ThemedText type="caption" themeColor="warning" style={{ fontWeight: '600' }}>
                Cara Memutus Koneksi di Android:
              </ThemedText>
              <ThemedText type="caption" themeColor="warning" style={styles.mt4}>
                1. Tarik panel cepat (Quick Settings) dari atas layar.{'\n'}
                2. Matikan Wi-Fi dan Data Seluler.{'\n'}
                3. Aktifkan Mode Pesawat (Airplane Mode).{'\n'}
                Catatan jujur: Android tidak mengizinkan aplikasi mengaktifkan Mode Pesawat secara
                otomatis.
              </ThemedText>
              {Platform.OS !== 'web' && (
                <Pressable onPress={() => Linking.openSettings()} style={styles.settingsLink}>
                  <ThemedText type="smallBold" themeColor="primary">
                    Buka Pengaturan Perangkat →
                  </ThemedText>
                </Pressable>
              )}
            </View>
          )}
        </Card>

        {/* Checklist Card (FR-OFF-004) */}
        <Card style={styles.card}>
          <ThemedText type="subtitle" style={styles.mb10}>
            2. Checklist Kesiapan Lokal
          </ThemedText>

          <CheckRow
            ok={packageOk}
            title="Paket Soal & Checksum Tervalidasi"
            subtitle={`${questionCount} butir soal tersedia lokal (v${exam.package_version}), tanpa kunci jawaban.`}
          />
          <CheckRow
            ok={scheduleCheck.open}
            title="Jadwal Ujian Aktif"
            subtitle={scheduleCheck.open ? 'Berada dalam rentang jadwal resmi.' : scheduleCheck.reason ?? ''}
          />
          <CheckRow
            ok={offlineOk}
            title="Mode Offline Penuh"
            subtitle={`Status deteksi: ${netReport?.connectionType ?? 'unknown'}`}
          />
        </Card>

        <View style={styles.actions}>
          <GradientButton
            text="Periksa Ulang Status"
            variant="outline"
            icon="refresh-outline"
            onPress={async () => {
              await recheckAll();
              showToast({
                tone: 'info',
                message: 'Status kesiapan perangkat dan jaringan diperbarui.',
              });
            }}
          />
          <GradientButton
            text="Lanjut Masukkan Token Soal"
            icon="key-outline"
            disabled={!canProceed}
            accessibilityHint={
              canProceed ? 'Lanjut memasukkan token soal ujian' : blockers.join('. ')
            }
            onPress={() =>
              router.push({
                pathname: '/(student)/exam/[id]/verify-face',
                params: { id: exam.exam_id },
              })
            }
          />
          {!canProceed && blockers.length > 0 && (
            <View
              style={[styles.constraintBox, { backgroundColor: theme.warningTint }]}
              accessibilityLiveRegion="polite"
            >
              <Ionicons name="lock-closed-outline" size={16} color={theme.warning} />
              <ThemedText type="caption" themeColor="warning" style={styles.constraintText}>
                Tombol lanjut terkunci: {blockers.join(' • ')}.
              </ThemedText>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function CheckRow({ ok, title, subtitle }: { ok: boolean; title: string; subtitle: string }) {
  const theme = useTheme();
  return (
    <View style={styles.checkRow}>
      <Ionicons
        name={ok ? 'checkmark-circle' : 'close-circle'}
        size={22}
        color={ok ? theme.success : theme.danger}
      />
      <View style={styles.checkText}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="caption" themeColor="textMuted">
          {subtitle}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  p20: { padding: 20 },
  scroll: { padding: 20, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  ml8: { marginLeft: 8 },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mb10: { marginBottom: 10 },
  card: { marginTop: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  instructionBox: { marginTop: 12, padding: 12, borderRadius: Radius.md },
  settingsLink: { marginTop: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  checkText: { flex: 1, marginLeft: 10 },
  actions: { marginTop: 18, gap: 10 },
  constraintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: Radius.md,
  },
  constraintText: { flex: 1, fontWeight: '600' },
});
