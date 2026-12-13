import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { router, useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { BottomTabInset } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';
import { avatarService } from '@/services/avatarService';
import { examPackageService } from '@/services/examPackageService';
import { useAuth } from '@/stores/AuthContext';

export default function StudentHomeScreen() {
  const theme = useTheme();
  const { session, isOfflineSession } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [summary, setSummary] = useState({
    available: 0,
    ready: 0,
    activeOrLocked: 0,
    pendingSync: 0,
  });

  const loadDashboard = useCallback(async () => {
    const schoolId = session?.activeMembership?.school_id;
    const userId = session?.user_id;
    if (!schoolId || !userId) return;

    const net = await NetInfo.fetch();
    const onlineNow = Boolean(net.isConnected && net.isInternetReachable !== false);
    setIsOnline(onlineNow);

    const [localExams, localAttempts, avatar] = await Promise.all([
      examLocalRepository.listLocalExams(),
      examLocalRepository.listAllAttempts(),
      avatarService.getLocalAvatar(userId),
    ]);
    setAvatarUri(avatar);

    let availableCount = localExams.length;
    if (onlineNow) {
      try {
        const remote = await examPackageService.listRemoteAssignedExams(schoolId);
        const ids = new Set([...localExams.map((e) => e.exam_id), ...remote.map((r) => r.id)]);
        availableCount = ids.size;
      } catch {
        // Fallback silently to local count when offline
      }
    }

    const readyCount = localExams.filter((e) => e.status === 'SIAP_DIKERJAKAN').length;
    const activeOrLockedCount = localAttempts.filter(
      (a) => a.status === 'IN_PROGRESS' || a.status === 'SUSPENDED',
    ).length;
    const pendingSyncCount = localAttempts.filter(
      (a) =>
        (a.status === 'COMPLETED_LOCAL' || a.status === 'SYNC_FAILED') && a.sync_status !== 'SENT',
    ).length;

    setSummary({
      available: availableCount,
      ready: readyCount,
      activeOrLocked: activeOrLockedCount,
      pendingSync: pendingSyncCount,
    });
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  }

  const studentName = session?.profile.full_name ?? 'Peserta Ujian';
  const nisn = session?.activeMembership?.student_profile?.nisn ?? '-';
  const schoolName = session?.activeMembership?.school.name ?? 'Sekolah';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Header greeting with Profile Avatar */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.push('/(student)/(tabs)/profile')}
            style={[styles.homeAvatar, { backgroundColor: theme.primarySoft }]}
            accessibilityRole="button"
            accessibilityLabel="Buka profil peserta"
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.homeAvatarImg} />
            ) : (
              <Ionicons name="person" size={22} color={theme.primary} />
            )}
          </Pressable>
          <View style={styles.headerLeft}>
            <ThemedText type="small" themeColor="textMuted">
              {schoolName}
            </ThemedText>
            <ThemedText type="title" numberOfLines={1} style={styles.name}>
              Halo, {studentName.split(' ')[0]}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              NISN: {nisn}
            </ThemedText>
          </View>
          <StatusBadge
            label={isOnline && !isOfflineSession ? 'Online' : 'Offline'}
            tone={isOnline && !isOfflineSession ? 'success' : 'warning'}
            icon={isOnline && !isOfflineSession ? 'wifi' : 'cloud-offline-outline'}
          />
        </View>

        {/* 4 Summary Metrics per FR-STU-001 (ZERO numeric scores!) */}
        <ThemedText type="subtitle" style={styles.sectionTitle}>
          Ringkasan Ujian Anda
        </ThemedText>
        <View style={styles.grid}>
          <Pressable style={styles.metricWrap} onPress={() => router.push('/(student)/(tabs)/exams')}>
            <Card style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: theme.infoTint }]}>
                <Ionicons name="document-text-outline" size={20} color={theme.info} />
              </View>
              <ThemedText type="hero">{summary.available}</ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                Ujian Tersedia
              </ThemedText>
            </Card>
          </Pressable>

          <Pressable style={styles.metricWrap} onPress={() => router.push('/(student)/(tabs)/exams')}>
            <Card style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: theme.successTint }]}>
                <Ionicons name="checkmark-done-outline" size={20} color={theme.success} />
              </View>
              <ThemedText type="hero">{summary.ready}</ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                Siap Dikerjakan
              </ThemedText>
            </Card>
          </Pressable>

          <Pressable style={styles.metricWrap} onPress={() => router.push('/(student)/(tabs)/exams')}>
            <Card style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: theme.warningTint }]}>
                <Ionicons name="lock-closed-outline" size={20} color={theme.warning} />
              </View>
              <ThemedText type="hero">{summary.activeOrLocked}</ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                Sedang / Terkunci
              </ThemedText>
            </Card>
          </Pressable>

          <Pressable style={styles.metricWrap} onPress={() => router.push('/(student)/(tabs)/tasks')}>
            <Card style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: theme.primarySoft }]}>
                <Ionicons name="cloud-upload-outline" size={20} color={theme.primary} />
              </View>
              <ThemedText type="hero">{summary.pendingSync}</ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                Menunggu Kirim
              </ThemedText>
            </Card>
          </Pressable>
        </View>

        {/* Quick Flow Guide */}
        <Card style={styles.guideCard}>
          <ThemedText type="subtitle">Alur Ujian Offline EduCBT</ThemedText>
          <View style={styles.stepList}>
            {[
              '1. Unduh paket soal di tab Ujian saat koneksi internet tersedia.',
              '2. Putuskan Wi-Fi/data & aktifkan Mode Pesawat sebelum menekan Mulai.',
              '3. Masukkan Token Soal dari Pengawas lalu kerjakan soal secara offline.',
              '4. Setelah selesai, nyalakan internet & kirim hasil di tab Tugas.',
            ].map((step) => (
              <ThemedText key={step} type="small" themeColor="textSecondary">
                {step}
              </ThemedText>
            ))}
          </View>
          <View style={styles.quickRow}>
            <View style={styles.flex1}>
              <GradientButton
                text="Buka Daftar Ujian"
                icon="list-outline"
                onPress={() => router.push('/(student)/(tabs)/exams')}
              />
            </View>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: BottomTabInset + 20 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  homeAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: 12,
  },
  homeAvatarImg: { width: 46, height: 46, borderRadius: 23 },
  headerLeft: { flex: 1, marginRight: 10 },
  name: { marginTop: 2 },
  alertCard: { marginBottom: 18 },
  alertRow: { flexDirection: 'row', alignItems: 'center' },
  alertIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  alertBody: { flex: 1 },
  mt4: { marginTop: 4 },
  mt12: { marginTop: 12 },
  sectionTitle: { marginBottom: 12 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  metricWrap: { width: '48%' },
  metricCard: { padding: 16 },
  metricIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  guideCard: { padding: 18 },
  stepList: { marginTop: 10, gap: 8, marginBottom: 16 },
  quickRow: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
});
