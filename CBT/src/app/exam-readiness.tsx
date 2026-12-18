import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { checkExamScheduleWindow } from '@/domain/validators';
import { faceAiService } from '@/services/faceAiService';
import { proctorService, type OfflineReadinessReport } from '@/services/proctorService';
import type { LocalExamRecord } from '@/types/cbt-exam';

export default function ExamReadinessScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [questionCount, setQuestionCount] = useState(0);
  const [netReport, setNetReport] = useState<OfflineReadinessReport | null>(null);
  const [proctorFaceVerified, setProctorFaceVerified] = useState(false);
  const [loading, setLoading] = useState(true);

  const recheckAll = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    const [loc, qs, report, faceStat] = await Promise.all([
      examLocalRepository.getLocalExam(id),
      examLocalRepository.getExamQuestions(id),
      proctorService.checkOfflineReadiness(),
      faceAiService.getExamProctorFaceStatus(id),
    ]);
    setExam(loc);
    setQuestionCount(qs.length);
    setNetReport(report);
    setProctorFaceVerified(faceStat.verified);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!id) {
        if (active) setLoading(false);
        return;
      }
      const [loc, qs, report, faceStat] = await Promise.all([
        examLocalRepository.getLocalExam(id),
        examLocalRepository.getExamQuestions(id),
        proctorService.checkOfflineReadiness(),
        faceAiService.getExamProctorFaceStatus(id),
      ]);
      if (!active) return;
      setExam(loc);
      setQuestionCount(qs.length);
      setNetReport(report);
      setProctorFaceVerified(faceStat.verified);
      setLoading(false);
    })();
    const unsub = proctorService.subscribeNetwork((report) => {
      setNetReport(report);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [id]);

  const scheduleCheck = exam
    ? checkExamScheduleWindow(exam)
    : { open: false, reason: 'Paket ujian lokal tidak ditemukan.' };
  const packageOk = questionCount > 0 && (exam?.needs_update ?? 0) === 0;
  // Pada perangkat mobile wajib Mode Pesawat / offline; di web dev boleh lanjut untuk pratinjau
  const offlineOk = Boolean(netReport?.isOfflineReady) || Platform.OS === 'web';
  const canProceed = Boolean(
    exam && packageOk && proctorFaceVerified && scheduleCheck.open && offlineOk,
  );

  const checks = [
    {
      title: 'Soal sudah siap di HP',
      description: packageOk
        ? `${questionCount} soal sudah tersimpan dan siap kamu kerjakan.`
        : 'Soal belum disiapkan. Kembali ke Detail Ujian dulu ya.',
      ok: packageOk,
    },
    {
      title: 'Verifikasi wajah pengawas',
      description: proctorFaceVerified
        ? 'Wajah pengawas sudah terverifikasi untuk sesi ujian ini.'
        : 'Wajib verifikasi wajah pengawas dulu sebelum mematikan koneksi.',
      ok: proctorFaceVerified,
    },
    {
      title: 'Waktu ujian sedang dibuka',
      description: scheduleCheck.open
        ? 'Kamu sudah bisa masuk dan mulai mengerjakan.'
        : scheduleCheck.reason ?? 'Ujian belum dibuka atau sudah berakhir.',
      ok: scheduleCheck.open,
    },
    {
      title: 'Mode Pesawat aktif',
      description:
        netReport?.isOfflineReady
          ? 'Internet sudah mati. Ujian bisa berjalan tenang tanpa gangguan.'
          : Platform.OS === 'web'
            ? 'Mode pratinjau browser aktif.'
            : 'Wi-Fi atau data seluler masih menyala. Aktifkan Mode Pesawat dulu ya.',
      ok: offlineOk,
    },
  ];

  const handleGoBack = () => {
    if (id) {
      router.navigate({
        pathname: '/verifikasi-wajah',
        params: { examId: id, examTitle: exam?.title ?? '' },
      } as unknown as Href);
    } else {
      router.navigate('/ujian-list' as Href);
    }
  };

  const handleContinue = () => {
    if (!id || !canProceed) return;
    router.push({ pathname: '/token-ujian', params: { id } } as unknown as Href);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Pressable onPress={handleGoBack} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
          <Text style={styles.backText}>Verifikasi Wajah</Text>
        </Pressable>

        {/* Stepper 5 tahap */}
        <View style={styles.stepper}>
          {['1. Unduh', '2. Wajah', '3. Offline', '4. Kode', '5. Ujian'].map((s, idx) => (
            <View
              key={s}
              style={[
                styles.stepPill,
                idx === 2 && styles.stepPillActive,
                idx < 2 && styles.stepPillDone,
              ]}
            >
              <Text
                style={[
                  styles.stepText,
                  (idx === 2 || idx < 2) && styles.stepTextActive,
                ]}
              >
                {s}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.header}>
          <Text style={styles.heading}>Matikan Koneksi</Text>
          <Text style={styles.subtitle}>
            {exam ? `${exam.title} • ${exam.subject_name}` : 'Pastikan HP kamu sudah siap sebelum mulai'}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#2575FC" style={{ marginVertical: 40 }} />
        ) : (
          <>
            {/* Ilustrasi status */}
            <View style={styles.heroCard}>
              <View
                style={[
                  styles.shieldCircle,
                  { backgroundColor: canProceed ? '#16B86A' : '#F59E0B' },
                ]}
              >
                <Ionicons
                  name={canProceed ? 'shield-checkmark' : 'airplane-outline'}
                  size={38}
                  color="#FFFFFF"
                />
              </View>
              <Text style={styles.heroStatus}>
                {canProceed
                  ? 'HP Kamu Sudah Siap!'
                  : !proctorFaceVerified
                    ? 'Verifikasi Wajah Pengawas Dulu Ya'
                    : 'Aktifkan Mode Pesawat Dulu Ya'}
              </Text>
              <Text style={styles.heroSub}>
                {canProceed
                  ? 'Semua sudah siap. Lanjutkan untuk memasukkan kode masuk ujian dari guru.'
                  : !proctorFaceVerified
                    ? 'Sebelum mematikan koneksi, tunjukkan HP ini ke pengawas untuk verifikasi wajah dulu.'
                    : 'Matikan Wi-Fi dan data seluler, lalu nyalakan Mode Pesawat agar kamu bisa mulai ujian.'}
              </Text>
            </View>

            {!proctorFaceVerified && id ? (
              <View style={{ marginBottom: 14 }}>
                <GradientButton
                  text="Verifikasi Wajah Pengawas Sekarang"
                  onPress={() =>
                    router.push({
                      pathname: '/verifikasi-wajah',
                      params: { examId: id, examTitle: exam?.title ?? '' },
                    } as unknown as Href)
                  }
                />
              </View>
            ) : null}

            {/* Panduan Mode Pesawat bila masih online di mobile */}
            {!netReport?.isOfflineReady && Platform.OS !== 'web' ? (
              <View style={styles.warningCard}>
                <Text style={styles.warningTitle}>Langkah Cepat Mematikan Internet:</Text>
                <Text style={styles.warningDesc}>
                  1. Usap layar dari atas ke bawah.{'\n'}
                  2. Matikan Wi-Fi dan Data Seluler.{'\n'}
                  3. Ketuk ikon Mode Pesawat.
                </Text>
                <Pressable onPress={() => Linking.openSettings()} style={styles.settingsBtn}>
                  <Ionicons name="settings-outline" size={16} color="#2575FC" />
                  <Text style={styles.settingsBtnText}>Buka Pengaturan HP</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Daftar pemeriksaan */}
            <View style={styles.checkList}>
              {checks.map((item) => (
                <View key={item.title} style={styles.checkCard}>
                  <View
                    style={[
                      styles.checkIcon,
                      { backgroundColor: item.ok ? '#DCFCE7' : '#FEE2E2' },
                    ]}
                  >
                    <Ionicons
                      name={item.ok ? 'checkmark' : 'close'}
                      size={18}
                      color={item.ok ? '#16A34A' : '#DC2626'}
                    />
                  </View>

                  <View style={styles.checkTextContainer}>
                    <Text style={styles.checkTitle}>{item.title}</Text>
                    <Text style={styles.checkDescription}>{item.description}</Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={{ marginTop: 24, gap: 10 }}>
              <View style={!canProceed ? { opacity: 0.5 } : undefined}>
                <GradientButton
                  text="Lanjut Masukkan Kode Ujian"
                  onPress={handleContinue}
                />
              </View>
              <Pressable onPress={recheckAll} style={styles.recheckBtn}>
                <Ionicons name="refresh-outline" size={16} color="#2575FC" />
                <Text style={styles.recheckText}>Cek Ulang Koneksi</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F3F7FF' },
  scrollContent: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: '#0F172A', marginLeft: 8 },
  stepper: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#E2EEFF',
    alignItems: 'center',
  },
  stepPillDone: { backgroundColor: '#16A34A' },
  stepPillActive: { backgroundColor: '#2575FC' },
  stepText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  stepTextActive: { color: '#FFFFFF' },
  header: { marginBottom: 18 },
  heading: { fontSize: 28, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 14, color: '#64748B', marginTop: 4 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 4,
  },
  shieldCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heroStatus: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  heroSub: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6, lineHeight: 19 },
  warningCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
  },
  warningTitle: { fontSize: 13, fontWeight: '700', color: '#B45309', marginBottom: 6 },
  warningDesc: { fontSize: 12, color: '#92400E', lineHeight: 19 },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  settingsBtnText: { fontSize: 12, fontWeight: '700', color: '#2575FC' },
  checkList: { gap: 10 },
  checkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EAF2FF',
  },
  checkIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  checkTextContainer: { flex: 1 },
  checkTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  checkDescription: { fontSize: 12, color: '#64748B', marginTop: 2 },
  recheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  recheckText: { fontSize: 13, fontWeight: '600', color: '#2575FC' },
});
