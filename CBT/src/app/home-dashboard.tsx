import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { ExamActionButton } from '@/components/ExamActionButton';
import { useAuth } from '@/context/auth-context';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { avatarService } from '@/services/avatarService';
import { examEngineService } from '@/services/examEngineService';
import type { ExamCatalogItem, LocalAttemptRecord, LocalExamRecord } from '@/types/cbt-exam';

const defaultAvatar = require('../../assets/home-avatar.png');

export default function HomeDashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [localMap, setLocalMap] = useState<Record<string, LocalExamRecord>>({});
  const [attemptMap, setAttemptMap] = useState<Record<string, LocalAttemptRecord>>({});

  const loadDashboard = useCallback(async () => {
    try {
      const net = await NetInfo.fetch();
      setIsOnline(Boolean(net.isConnected && net.isInternetReachable !== false));

      await examEngineService.syncPendingResetsForStudent(user?.id);

      const [catalog, localList, attempts, avatar] = await Promise.all([
        examEngineService.listExamCatalog({ kelas: user?.kelas }),
        examLocalRepository.listLocalExams(),
        examLocalRepository.listAllAttempts(),
        user?.id ? avatarService.getLocalAvatar(user.id) : Promise.resolve(null),
      ]);

      const locById: Record<string, LocalExamRecord> = {};
      for (const l of localList) locById[l.exam_id] = l;
      const attById: Record<string, LocalAttemptRecord> = {};
      for (const a of attempts) attById[a.exam_id] = a;

      setExams(catalog);
      setLocalMap(locById);
      setAttemptMap(attById);
      setAvatarUri(avatar);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.kelas]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  };

  const readyCount = exams.filter((e) => {
    const loc = localMap[e.id];
    const att = attemptMap[e.id];
    return Boolean(loc?.downloaded_at) && !att;
  }).length;

  const doneCount = Object.values(attemptMap).filter(
    (a) => a.status === 'COMPLETED_LOCAL' || a.status === 'EVALUATED' || a.sync_status === 'SENT',
  ).length;

  const pendingSyncCount = Object.values(attemptMap).filter(
    (a) => (a.status === 'COMPLETED_LOCAL' || a.status === 'SYNC_FAILED') && a.sync_status !== 'SENT',
  ).length;

  const progressPct = exams.length > 0 ? Math.round((doneCount / exams.length) * 100) : 0;
  const firstName = (user?.nama ?? 'Siswa').trim().split(/\s+/)[0];

  const openExam = (exam: ExamCatalogItem) => {
    const att = attemptMap[exam.id];
    if (att && (att.status === 'IN_PROGRESS' || att.status === 'SUSPENDED')) {
      router.push({ pathname: '/exam-room', params: { id: exam.id } } as unknown as Href);
      return;
    }
    const loc = localMap[exam.id];
    router.push({
      pathname: '/detail-ujian',
      params: { id: exam.id, status: loc?.downloaded_at ? 'siap' : 'download' },
    } as unknown as Href);
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient
        colors={['#F8FBFF', '#EAF2FF']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.blobTop} pointerEvents="none" />
      <View style={styles.blobRight} pointerEvents="none" />

      <SafeAreaView style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0F6BFF']} />}
        >
          {/* Header Sapaan (Desain Terang Fadli) */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>Halo, {firstName}</Text>
              <Text style={styles.subtitle}>Siap mengikuti ujian hari ini?</Text>
              <View style={styles.statusChipRow}>
                <View style={[styles.connBadge, { backgroundColor: isOnline ? '#E8FBEF' : '#FEF3C7' }]}>
                  <Ionicons
                    name={isOnline ? 'cloud-done-outline' : 'airplane-outline'}
                    size={13}
                    color={isOnline ? '#16A34A' : '#D97706'}
                  />
                  <Text style={[styles.connText, { color: isOnline ? '#16A34A' : '#D97706' }]}>
                    {isOnline ? 'Terhubung' : 'Tanpa Internet'}
                  </Text>
                </View>
                {user?.kelas ? (
                  <View style={styles.kelasBadge}>
                    <Text style={styles.kelasText}>Kelas {user.kelas}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <Pressable onPress={() => router.navigate('/profile' as Href)} style={styles.avatarWrap}>
              <Image
                source={avatarUri ? { uri: avatarUri } : defaultAvatar}
                style={styles.avatarImg}
              />
            </Pressable>
          </View>

          {/* Kartu Progress Ujian */}
          <View style={styles.progressCard}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.progressLabel}>Progres Ujian</Text>
                <Text style={styles.progressSub}>
                  {doneCount} dari {exams.length} ujian selesai
                </Text>
              </View>
              <View style={styles.pctBadge}>
                <Text style={styles.pctText}>{progressPct}%</Text>
              </View>
            </View>
            <View style={styles.progressTrack}>
              <LinearGradient
                colors={['#0F6BFF', '#67E8F9']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.progressFill, { width: `${Math.max(8, progressPct)}%` }]}
              />
            </View>
          </View>

          {/* 2 Kartu Ringkasan */}
          <View style={styles.statsRow}>
            <Pressable
              style={styles.statCard}
              onPress={() => router.navigate('/ujian-list' as Href)}
            >
              <View style={[styles.statIcon, { backgroundColor: '#EAF2FF' }]}>
                <Ionicons name="document-text-outline" size={20} color="#0F6BFF" />
              </View>
              <Text style={styles.statValue}>{readyCount}</Text>
              <Text style={styles.statLabel}>Soal Siap Dikerjakan</Text>
            </Pressable>

            <Pressable
              style={styles.statCard}
              onPress={() => router.navigate('/tugas' as Href)}
            >
              <View
                style={[
                  styles.statIcon,
                  { backgroundColor: pendingSyncCount > 0 ? '#FEF3C7' : '#E8FBEF' },
                ]}
              >
                <Ionicons
                  name={pendingSyncCount > 0 ? 'cloud-upload-outline' : 'checkmark-done-outline'}
                  size={20}
                  color={pendingSyncCount > 0 ? '#D97706' : '#16A34A'}
                />
              </View>
              <Text style={styles.statValue}>{pendingSyncCount}</Text>
              <Text style={styles.statLabel}>Belum Dikirim</Text>
            </Pressable>
          </View>

          {/* Daftar Ujian Tersedia */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Ujian Tersedia</Text>
            <Pressable onPress={() => router.navigate('/ujian-list' as Href)}>
              <Text style={styles.seeAll}>Lihat semua ›</Text>
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#0F6BFF" style={{ marginVertical: 24 }} />
          ) : (
            exams.slice(0, 4).map((exam) => {
              const loc = localMap[exam.id];
              const att = attemptMap[exam.id];
              const isDone =
                att?.status === 'COMPLETED_LOCAL' ||
                att?.status === 'EVALUATED' ||
                att?.sync_status === 'SENT';
              const isLocked = att?.status === 'SUSPENDED';
              const isInProgress = att?.status === 'IN_PROGRESS';
              const isDownloaded = Boolean(loc?.downloaded_at);

              return (
                <Pressable
                  key={exam.id}
                  onPress={() => openExam(exam)}
                  style={({ pressed }) => [styles.examCard, pressed && { opacity: 0.9 }]}
                >
                  <View style={styles.examIconBox}>
                    <Ionicons name="book-outline" size={22} color="#0F6BFF" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 14, marginRight: 10 }}>
                    <Text style={styles.examTitle} numberOfLines={1}>
                      {exam.judul}
                    </Text>
                    <Text style={styles.examMeta} numberOfLines={1}>
                      {exam.jumlahSoal} soal • {exam.durasiMenit} menit
                    </Text>
                    {isLocked ? (
                      <Text style={styles.lockedHint}>Ujian dijeda — minta kode 6 angka ke pengawas</Text>
                    ) : isInProgress ? (
                      <Text style={styles.progressHint}>Sedang dikerjakan</Text>
                    ) : isDone ? (
                      <Text style={styles.doneHint}>
                        {att?.sync_status === 'SENT' ? 'Sudah terkirim • Bukti pengiriman siap' : 'Selesai • Kirim jawaban di menu Tugas'}
                      </Text>
                    ) : null}
                  </View>

                  {isDone ? (
                    <View style={styles.donePill}>
                      <Text style={styles.donePillText}>Selesai</Text>
                    </View>
                  ) : isLocked || isInProgress ? (
                    <View style={[styles.donePill, { backgroundColor: isLocked ? '#FEE2E2' : '#FEF3C7' }]}>
                      <Text style={[styles.donePillText, { color: isLocked ? '#DC2626' : '#D97706' }]}>
                        {isLocked ? 'Dijeda' : 'Lanjut'}
                      </Text>
                    </View>
                  ) : (
                    <ExamActionButton
                      variant={isDownloaded ? 'siap' : 'download'}
                      onPress={() => openExam(exam)}
                    />
                  )}
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const cardShadow = {
  shadowColor: '#0D1F47',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.07,
  shadowRadius: 16,
  elevation: 4,
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FBFF' },
  safe: { flex: 1 },
  blobTop: {
    position: 'absolute',
    top: -60,
    left: -70,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: '#60A5FA',
    opacity: 0.16,
  },
  blobRight: {
    position: 'absolute',
    top: 120,
    right: -70,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: '#67E8F9',
    opacity: 0.16,
  },
  scroll: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 112,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
  },
  statusChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  connBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  connText: { fontSize: 11, fontWeight: '700' },
  kelasBadge: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kelasText: { fontSize: 11, fontWeight: '700', color: '#0F6BFF' },
  avatarWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: '#EAF2FF',
    ...cardShadow,
  },
  avatarImg: { width: '100%', height: '100%' },
  progressCard: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    marginBottom: 16,
    ...cardShadow,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  progressSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  pctBadge: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pctText: { fontSize: 13, fontWeight: '800', color: '#0F6BFF' },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: '#E2EEFF',
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: { height: '100%', borderRadius: 999 },
  statsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    ...cardShadow,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 26, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  statLabel: { fontSize: 12, color: '#64748B', fontWeight: '500', marginTop: 2 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  seeAll: { fontSize: 13, fontWeight: '600', color: '#0F6BFF' },
  examCard: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    ...cardShadow,
  },
  examIconBox: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  examTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  examMeta: { fontSize: 12, color: '#64748B', marginTop: 3 },
  lockedHint: { fontSize: 11, color: '#DC2626', fontWeight: '600', marginTop: 3 },
  progressHint: { fontSize: 11, color: '#D97706', fontWeight: '600', marginTop: 3 },
  doneHint: { fontSize: 11, color: '#16A34A', fontWeight: '600', marginTop: 3 },
  donePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#E8FBEF',
  },
  donePillText: { fontSize: 12, fontWeight: '700', color: '#16A34A' },
});
