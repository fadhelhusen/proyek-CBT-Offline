import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { ExamStepper } from '@/components/exam/ExamStepper';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Radius } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import {
  examPackageService,
  type PackageDownloadProgress,
} from '@/services/examPackageService';
import { proctorService } from '@/services/proctorService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import type { LocalAttemptRecord, LocalExamRecord, RemoteAssignedExam } from '@/types/educbt';

export default function ExamDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [remoteExam, setRemoteExam] = useState<RemoteAssignedExam | null>(null);
  const [localExam, setLocalExam] = useState<LocalExamRecord | null>(null);
  const [attempt, setAttempt] = useState<LocalAttemptRecord | null>(null);
  const [cachedTokenCount, setCachedTokenCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<PackageDownloadProgress | null>(null);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const schoolId = session?.activeMembership?.school_id;
      const net = await NetInfo.fetch();
      const online = Boolean(net.isConnected && net.isInternetReachable !== false);

      if (online && schoolId) {
        try {
          const resets = await academicService.listMyExamResets(schoolId);
          await examLocalRepository.applyServerExamResets(resets);
        } catch {
          // Offline safe
        }
      }

      const [loc, att, cachedToks] = await Promise.all([
        examLocalRepository.getLocalExam(id),
        examLocalRepository.getAttemptByExamId(id),
        examLocalRepository.getProctorTokensByExam(id),
      ]);
      setLocalExam(loc);
      setAttempt(att);
      setCachedTokenCount(cachedToks.filter((t) => t.used_locally === 0).length);

      if (online && schoolId) {
        try {
          const all = await examPackageService.listRemoteAssignedExams(schoolId);
          setRemoteExam(all.find((e) => e.id === id) ?? null);
        } catch {
          // Offline fallback uses localExam
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat detail ujian.');
    } finally {
      setLoading(false);
    }
  }, [id, session]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  async function handleDownload() {
    if (!remoteExam) {
      setError('Hubungkan ke internet untuk mengunduh paket ujian.');
      return;
    }
    setError('');
    setDownloading(true);
    try {
      const saved = await examPackageService.downloadAndVerifyExamPackage(
        remoteExam,
        setProgress,
      );
      setLocalExam(saved);
      showToast({
        tone: 'success',
        message: `Paket v${saved.package_version} terverifikasi SHA-256 & siap mode offline.`,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unduhan paket gagal. Coba ulang.';
      setError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setDownloading(false);
    }
  }

  const title = localExam?.title ?? remoteExam?.title ?? 'Detail Ujian';
  const subject = localExam?.subject_name ?? remoteExam?.subject_name ?? '-';
  const durationMinutes = localExam
    ? Math.round(localExam.duration_seconds / 60)
    : remoteExam?.duration_minutes ?? 0;
  const questionCount =
    localExam?.question_count ?? remoteExam?.current_package?.question_count ?? 0;
  const instructions =
    localExam?.instructions ||
    remoteExam?.instructions ||
    'Kerjakan dengan jujur pada mode offline setelah mengunduh paket soal.';
  const startsAt = localExam?.starts_at ?? remoteExam?.starts_at;
  const endsAt = localExam?.ends_at ?? remoteExam?.ends_at;

  const isDownloaded = Boolean(localExam && localExam.downloaded_at);
  const needsUpdate = Boolean(
    localExam &&
      !attempt &&
      remoteExam?.current_package &&
      localExam.package_version < remoteExam.current_package.version,
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
          <ThemedText type="smallBold" style={styles.ml8}>
            Daftar Ujian
          </ThemedText>
        </Pressable>

        {loading ? (
          <StateView mode="loading" title="Memuat detail ujian..." />
        ) : !localExam && !remoteExam ? (
          <StateView
            mode="error"
            title="Ujian tidak ditemukan"
            description={error || 'Pastikan Anda terhubung ke internet untuk memuat ujian ini.'}
            actionLabel="Coba Lagi"
            onAction={loadData}
          />
        ) : (
          <>
            <ExamStepper currentStep={1} />
            <Card style={styles.card}>
              <StatusBadge label={subject} tone="info" icon="book-outline" />
              <ThemedText type="title" style={styles.mt10}>
                {title}
              </ThemedText>

              <View style={styles.metaGrid}>
                <View style={styles.metaItem}>
                  <ThemedText type="caption" themeColor="textMuted">
                    Durasi
                  </ThemedText>
                  <ThemedText type="smallBold">{durationMinutes} Menit</ThemedText>
                </View>
                <View style={styles.metaItem}>
                  <ThemedText type="caption" themeColor="textMuted">
                    Jumlah Soal
                  </ThemedText>
                  <ThemedText type="smallBold">{questionCount} Soal (A–D)</ThemedText>
                </View>
                <View style={styles.metaItem}>
                  <ThemedText type="caption" themeColor="textMuted">
                    Mulai Jadwal
                  </ThemedText>
                  <ThemedText type="caption">
                    {startsAt ? new Date(startsAt).toLocaleString('id-ID') : '-'}
                  </ThemedText>
                </View>
                <View style={styles.metaItem}>
                  <ThemedText type="caption" themeColor="textMuted">
                    Batas Akhir
                  </ThemedText>
                  <ThemedText type="caption">
                    {endsAt ? new Date(endsAt).toLocaleString('id-ID') : '-'}
                  </ThemedText>
                </View>
              </View>
            </Card>

            <Card style={styles.card}>
              <ThemedText type="subtitle">Instruksi Persiapan</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.mt8}>
                {instructions}
              </ThemedText>
            </Card>

            <Card style={styles.card}>
              <View style={styles.rowBetween}>
                <ThemedText type="subtitle">Status Paket Offline</ThemedText>
                <StatusBadge
                  label={
                    isDownloaded
                      ? needsUpdate
                        ? 'Perlu Pembaruan'
                        : 'Siap & Terverifikasi'
                      : 'Belum Diunduh'
                  }
                  tone={isDownloaded ? (needsUpdate ? 'warning' : 'success') : 'neutral'}
                />
              </View>

              {isDownloaded && localExam && (
                <View style={styles.mt10}>
                  <ThemedText type="caption" themeColor="textMuted">
                    Package: v{localExam.package_version} • Token Soal:{' '}
                    {localExam.access_token_hint ?? 'None'} • Unlock Hash Cache: {cachedTokenCount}
                  </ThemedText>
                  <ThemedText type="code" themeColor="textSecondary" numberOfLines={1}>
                    SHA-256: {localExam.manifest_hash.slice(0, 24)}...
                  </ThemedText>
                  <ThemedText type="caption" themeColor="success" style={styles.mt4}>
                    ✓ Verified (No Answer Key) • Stored in local SQLite
                  </ThemedText>
                  <Pressable
                    onPress={async () => {
                      try {
                        const cnt = await proctorService.refreshExamUnlockTokensOnline(
                          localExam.school_id,
                          localExam.exam_id,
                        );
                        setCachedTokenCount(cnt);
                        showToast({
                          tone: 'success',
                          message: `${cnt} hash token unlock Operator tersinkronisasi lokal.`,
                        });
                      } catch {
                        showToast({
                          tone: 'warning',
                          message: 'Sync hash gagal. Pastikan koneksi internet aktif.',
                        });
                      }
                    }}
                    style={styles.mt8}
                    accessibilityRole="button"
                    accessibilityLabel="Sync hash token unlock terbaru"
                  >
                    <ThemedText type="linkPrimary">Sync Hash Token Unlock Terbaru</ThemedText>
                  </Pressable>
                </View>
              )}

              {downloading && progress && (
                <View style={styles.progressWrap}>
                  <ThemedText type="caption" themeColor="primary">
                    {progress.step} ({progress.percent}%)
                  </ThemedText>
                  <View style={[styles.track, { backgroundColor: theme.inputBorder }]}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${progress.percent}%`, backgroundColor: theme.primary },
                      ]}
                    />
                  </View>
                </View>
              )}

              {!!error && (
                <View style={[styles.errorBox, { backgroundColor: theme.dangerTint }]}>
                  <ThemedText type="small" themeColor="danger">
                    {error}
                  </ThemedText>
                </View>
              )}

              <View style={styles.actions}>
                {(!isDownloaded || needsUpdate) && !attempt && (
                  <GradientButton
                    text={needsUpdate ? 'Perbarui Paket Ujian' : 'Unduh Paket Ujian'}
                    icon="cloud-download-outline"
                    loading={downloading}
                    onPress={handleDownload}
                  />
                )}

                {isDownloaded && !needsUpdate && !attempt && (
                  <GradientButton
                    text="Lanjut ke Persiapan Offline"
                    icon="shield-checkmark-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/(student)/exam/[id]/prepare',
                        params: { id: localExam!.exam_id },
                      })
                    }
                  />
                )}

                {attempt &&
                  (attempt.status === 'IN_PROGRESS' || attempt.status === 'SUSPENDED') && (
                    <GradientButton
                      text={
                        attempt.status === 'SUSPENDED'
                          ? 'Buka Layar Kunci Pengawas'
                          : 'Lanjutkan Ujian'
                      }
                      icon="play-outline"
                      onPress={() =>
                        router.push({
                          pathname: '/(student)/exam/[id]/room',
                          params: { id: localExam!.exam_id },
                        })
                      }
                    />
                  )}
              </View>
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  ml8: { marginLeft: 8 },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mt10: { marginTop: 10 },
  card: { marginBottom: 14 },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
    gap: 12,
  },
  metaItem: { width: '46%' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressWrap: { marginTop: 14 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 6 },
  fill: { height: '100%' },
  errorBox: { marginTop: 12, padding: 10, borderRadius: Radius.sm },
  actions: { marginTop: 16, gap: 10 },
});
