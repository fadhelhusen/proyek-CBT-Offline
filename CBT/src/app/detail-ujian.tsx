import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import { useAuth } from '@/context/auth-context';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { safeGoBack, setActiveExamFlow, setBackBlocked } from '@/lib/back-navigation';
import { examEngineService, type DownloadProgress } from '@/services/examEngineService';
import type { ExamCatalogItem, LocalAttemptRecord, LocalExamRecord } from '@/types/cbt-exam';

const C = {
  bg: '#F8FBFF',
  ink: '#0F172A',
  muted: '#64748B',
  soft: '#94A3B8',
  blue: '#2575FC',
  blueTint: '#EAF2FF',
  green: '#16A34A',
  greenTint: '#E8FBEF',
  amber: '#D97706',
  amberTint: '#FEF3C7',
  red: '#DC2626',
  redTint: '#FEE2E2',
};

export default function DetailUjianScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [catalogExam, setCatalogExam] = useState<ExamCatalogItem | null>(null);
  const [localExam, setLocalExam] = useState<LocalExamRecord | null>(null);
  const [attempt, setAttempt] = useState<LocalAttemptRecord | null>(null);
  const [cachedTokenCount, setCachedTokenCount] = useState(0);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress>({ step: '', percent: 0 });
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await examEngineService.syncPendingResetsForStudent(user?.id);
      const [catalog, loc, att, toks] = await Promise.all([
        examEngineService.listExamCatalog({ kelas: user?.kelas }),
        examLocalRepository.getLocalExam(id),
        examLocalRepository.getAttemptByExamId(id),
        examLocalRepository.getProctorTokensByExam(id),
      ]);
      const found = catalog.find((e) => e.id === id) ?? null;
      setCatalogExam(found);
      setLocalExam(loc);
      setAttempt(att);
      setCachedTokenCount(toks.filter((t) => t.used_locally === 0).length);
      setActiveExamFlow(id, loc?.title ?? found?.judul ?? null);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal memuat detail ujian.');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  useFocusEffect(
    useCallback(() => {
      setBackBlocked(
        downloading ? 'Tunggu hingga proses unduh paket soal selesai.' : null,
      );
      return () => setBackBlocked(null);
    }, [downloading]),
  );

  const handleGoBack = () => {
    if (downloading) return;
    safeGoBack('/ujian-list' as Href, '/detail-ujian');
  };

  const handleDownload = async () => {
    if (!catalogExam) return;
    setShowConfirmModal(false);
    setErrorMsg('');
    setDownloading(true);
    try {
      const saved = await examEngineService.downloadExamPackage(catalogExam, setProgress);
      setLocalExam(saved);
      const toks = await examLocalRepository.getProctorTokensByExam(catalogExam.id);
      setCachedTokenCount(toks.filter((t) => t.used_locally === 0).length);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal mengunduh paket ujian.');
    } finally {
      setDownloading(false);
    }
  };

  const title = localExam?.title ?? catalogExam?.judul ?? 'Detail Ujian';
  const subject = localExam?.subject_name ?? catalogExam?.mapel ?? '-';
  const kelas = localExam?.kelas || catalogExam?.kelas || user?.kelas || '-';
  const durationMinutes = localExam
    ? Math.round(localExam.duration_seconds / 60)
    : catalogExam?.durasiMenit ?? 60;
  const questionCount = localExam?.question_count ?? catalogExam?.jumlahSoal ?? 0;
  const instructions =
    localExam?.instructions ??
    catalogExam?.instruksi ??
    'Siapkan soal terlebih dahulu, lalu aktifkan Mode Pesawat agar ujian berjalan tenang dan lancar.';

  const isDownloaded = Boolean(localExam?.downloaded_at);
  const isCompleted =
    attempt?.status === 'COMPLETED_LOCAL' ||
    attempt?.status === 'EVALUATED' ||
    attempt?.sync_status === 'SENT';
  const isActiveOrLocked = attempt?.status === 'IN_PROGRESS' || attempt?.status === 'SUSPENDED';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={handleGoBack} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={C.ink} />
          <Text style={styles.backText}>Kembali</Text>
        </Pressable>

        {/* Stepper 5 tahap */}
        <View style={styles.stepper}>
          {['1. Unduh', '2. Wajah', '3. Offline', '4. Kode', '5. Ujian'].map((s, idx) => (
            <View key={s} style={[styles.stepPill, idx === 0 && styles.stepPillActive]}>
              <Text style={[styles.stepText, idx === 0 && styles.stepTextActive]}>{s}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <View style={styles.centerCard}>
            <ActivityIndicator size="large" color={C.blue} />
            <Text style={styles.mutedText}>Menyiapkan informasi ujian...</Text>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: isCompleted
                        ? C.greenTint
                        : isActiveOrLocked
                          ? C.amberTint
                          : isDownloaded
                            ? C.greenTint
                            : C.blueTint,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      isCompleted
                        ? 'checkmark-circle'
                        : isDownloaded
                          ? 'cloud-done-outline'
                          : 'cloud-download-outline'
                    }
                    size={14}
                    color={
                      isCompleted
                        ? C.green
                        : isActiveOrLocked
                          ? C.amber
                          : isDownloaded
                            ? C.green
                            : C.blue
                    }
                  />
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: isCompleted
                          ? C.green
                          : isActiveOrLocked
                            ? C.amber
                            : isDownloaded
                              ? C.green
                              : C.blue,
                      },
                    ]}
                  >
                    {isCompleted
                      ? 'UJIAN SELESAI'
                      : attempt?.status === 'SUSPENDED'
                        ? 'UJIAN DIJEDA'
                        : attempt?.status === 'IN_PROGRESS'
                          ? 'SEDANG DIKERJAKAN'
                          : isDownloaded
                            ? 'SIAP DIKERJAKAN'
                            : 'PERLU DISIAPKAN'}
                  </Text>
                </View>
                <Text style={styles.kelasTag}>Kelas {kelas}</Text>
              </View>

              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subject}>{subject}</Text>

              <View style={styles.metaGrid}>
                <View style={styles.metaBox}>
                  <Ionicons name="help-circle-outline" size={20} color={C.blue} />
                  <Text style={styles.metaValue}>{questionCount} Soal</Text>
                  <Text style={styles.metaLabel}>Pilihan Ganda</Text>
                </View>
                <View style={styles.metaBox}>
                  <Ionicons name="time-outline" size={20} color={C.blue} />
                  <Text style={styles.metaValue}>{durationMinutes} Menit</Text>
                  <Text style={styles.metaLabel}>Durasi Ujian</Text>
                </View>
              </View>
            </View>

            {/* Instruksi */}
            <View style={styles.infoCard}>
              <Text style={styles.cardHeading}>Petunjuk Ujian</Text>
              <Text style={styles.bodyText}>{instructions}</Text>

              {isDownloaded && localExam ? (
                <View style={styles.verifiedBox}>
                  <Ionicons name="shield-checkmark" size={18} color={C.green} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.verifiedTitle}>Soal Sudah Tersimpan di HP</Text>
                    <Text style={styles.verifiedSub}>
                      {cachedTokenCount > 0
                        ? 'Ujian ini sudah aman dan siap kamu kerjakan tanpa internet, termasuk bantuan pembuka dari pengawas.'
                        : 'Ujian ini sudah aman dan siap kamu kerjakan tanpa perlu koneksi internet.'}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            {/* Progress download */}
            {downloading ? (
              <View style={styles.progressCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.progressStep}>{progress.step || 'Mengunduh...'}</Text>
                  <Text style={styles.progressPct}>{progress.percent}%</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${progress.percent}%` }]} />
                </View>
              </View>
            ) : null}

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={18} color={C.red} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* Tombol Aksi Utama */}
            <View style={styles.actionArea}>
              {isCompleted ? (
                <GradientButton
                  text="Lihat Status Kirim di Menu Tugas"
                  onPress={() => router.navigate('/tugas' as Href)}
                />
              ) : isActiveOrLocked ? (
                <GradientButton
                  text={attempt?.status === 'SUSPENDED' ? 'Buka Jeda & Lanjutkan Ujian' : 'Lanjutkan Pengerjaan'}
                  onPress={() =>
                    router.push({ pathname: '/exam-room', params: { id } } as unknown as Href)
                  }
                />
              ) : isDownloaded ? (
                <>
                  <GradientButton
                    text="Lanjut Verifikasi Wajah Pengawas"
                    onPress={() =>
                      router.push({
                        pathname: '/verifikasi-wajah',
                        params: { examId: id, examTitle: title },
                      } as unknown as Href)
                    }
                  />
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => setShowConfirmModal(true)}
                    disabled={downloading}
                  >
                    <Ionicons name="refresh-outline" size={16} color={C.blue} />
                    <Text style={styles.secondaryBtnText}>Perbarui Soal</Text>
                  </Pressable>
                </>
              ) : (
                <GradientButton
                  text={downloading ? 'Menyiapkan Soal...' : 'Siapkan Soal di HP'}
                  onPress={() => setShowConfirmModal(true)}
                />
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Modal Konfirmasi Unduh */}
      <Modal
        visible={showConfirmModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfirmModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <Ionicons name="cloud-download-outline" size={28} color={C.blue} />
            </View>
            <Text style={styles.modalTitle}>Siapkan Soal Sekarang?</Text>
            <Text style={styles.modalDesc}>
              Soal &ldquo;{title}&rdquo; akan disimpan sementara di HP kamu supaya kamu tetap bisa mengerjakan ujian dengan lancar meski tanpa internet.
            </Text>
            <View style={styles.modalBtns}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowConfirmModal(false)}>
                <Text style={styles.cancelBtnText}>Nanti Dulu</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleDownload}>
                <Text style={styles.confirmBtnText}>Siapkan Soal</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 22, paddingBottom: 44 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  backText: { fontSize: 15, fontWeight: '600', color: C.ink, marginLeft: 8 },
  stepper: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
  },
  stepPillActive: { backgroundColor: C.blue },
  stepText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  stepTextActive: { color: '#FFFFFF' },
  centerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    gap: 12,
  },
  mutedText: { fontSize: 13, color: C.muted },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 20,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 4,
    marginBottom: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: { fontSize: 11, fontWeight: '800' },
  kelasTag: { fontSize: 12, fontWeight: '600', color: C.muted },
  title: { fontSize: 22, fontWeight: '800', color: C.ink },
  subject: { fontSize: 14, color: C.muted, marginTop: 4 },
  metaGrid: { flexDirection: 'row', gap: 12, marginTop: 18 },
  metaBox: {
    flex: 1,
    backgroundColor: '#F8FBFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2EEFF',
  },
  metaValue: { fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 6 },
  metaLabel: { fontSize: 11, color: C.muted, marginTop: 2 },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EEF2FF',
  },
  cardHeading: { fontSize: 15, fontWeight: '700', color: C.ink, marginBottom: 8 },
  bodyText: { fontSize: 13, color: '#475569', lineHeight: 20 },
  verifiedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.greenTint,
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
  },
  verifiedTitle: { fontSize: 13, fontWeight: '700', color: C.green },
  verifiedSub: { fontSize: 11, color: '#15803D', marginTop: 2 },
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressStep: { fontSize: 13, fontWeight: '600', color: C.ink, flex: 1 },
  progressPct: { fontSize: 13, fontWeight: '800', color: C.blue },
  track: { height: 8, backgroundColor: '#E2EEFF', borderRadius: 999, overflow: 'hidden', marginTop: 10 },
  fill: { height: '100%', backgroundColor: C.blue, borderRadius: 999 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.redTint,
    padding: 12,
    borderRadius: 14,
    marginBottom: 16,
  },
  errorText: { flex: 1, fontSize: 12, color: C.red, fontWeight: '600' },
  actionArea: { gap: 12, marginTop: 4 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '600', color: C.blue },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 24,
    alignItems: 'center',
  },
  modalIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.blueTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  modalDesc: { fontSize: 13, color: C.muted, textAlign: 'center', lineHeight: 20, marginTop: 8 },
  modalBtns: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 22 },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  confirmBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
