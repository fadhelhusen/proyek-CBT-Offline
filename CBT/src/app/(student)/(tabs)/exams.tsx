import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { router, useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { BottomTabInset, Radius } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { examPackageService } from '@/services/examPackageService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import type { StudentExamUiStatus } from '@/types/educbt';

interface MergedExamItem {
  examId: string;
  title: string;
  subjectName: string;
  durationMinutes: number;
  questionCount: number;
  startsAt: string;
  endsAt: string;
  uiStatus: StudentExamUiStatus;
  needsUpdate: boolean;
  isLocalOnly: boolean;
}

const STATUS_META: Record<
  StudentExamUiStatus,
  { label: string; tone: BadgeTone; icon: keyof typeof Ionicons.glyphMap }
> = {
  BELUM_DIUNDUH: { label: 'Belum Diunduh', tone: 'neutral', icon: 'cloud-download-outline' },
  MENGUNDUH: { label: 'Mengunduh', tone: 'info', icon: 'sync-outline' },
  SIAP_DIKERJAKAN: { label: 'Siap Dikerjakan', tone: 'success', icon: 'checkmark-circle' },
  SEDANG_DIKERJAKAN: { label: 'Sedang Dikerjakan', tone: 'info', icon: 'play-circle' },
  TERKUNCI: { label: 'Terkunci', tone: 'warning', icon: 'lock-closed' },
  SELESAI: { label: 'Selesai', tone: 'success', icon: 'ribbon-outline' },
};

export default function StudentExamsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'READY' | 'PENDING'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<MergedExamItem[]>([]);

  const loadExams = useCallback(async () => {
    const schoolId = session?.activeMembership?.school_id;
    if (!schoolId) return;
    setError(null);

    try {
      const net = await NetInfo.fetch();
      const online = Boolean(net.isConnected && net.isInternetReachable !== false);
      setIsOffline(!online);

      if (online) {
        try {
          const resets = await academicService.listMyExamResets(schoolId);
          const cleared = await examLocalRepository.applyServerExamResets(resets);
          if (cleared.length > 0) {
            showToast({
              tone: 'info',
              message: `${cleared.length} ujian telah direset oleh Operator Sekolah dan siap dikerjakan ulang.`,
            });
          }
        } catch {
          // Ignore transient reset check failure
        }
      }

      const [localExams, localAttempts] = await Promise.all([
        examLocalRepository.listLocalExams(),
        examLocalRepository.listAllAttempts(),
      ]);

      const attemptMap = new Map(localAttempts.map((a) => [a.exam_id, a]));
      const localMap = new Map(localExams.map((e) => [e.exam_id, e]));

      const merged = new Map<string, MergedExamItem>();

      if (online) {
        try {
          const remoteList = await examPackageService.listRemoteAssignedExams(schoolId);
          for (const r of remoteList) {
            const loc = localMap.get(r.id);
            const att = attemptMap.get(r.id);
            let uiStatus: StudentExamUiStatus = loc ? loc.status : 'BELUM_DIUNDUH';
            if (att) {
              if (att.status === 'IN_PROGRESS') uiStatus = 'SEDANG_DIKERJAKAN';
              else if (att.status === 'SUSPENDED') uiStatus = 'TERKUNCI';
              else if (
                att.status === 'COMPLETED_LOCAL' ||
                att.status === 'SUBMITTING' ||
                att.status === 'SUBMITTED' ||
                att.status === 'EVALUATED' ||
                att.status === 'REVIEW_REQUIRED' ||
                att.status === 'SYNC_FAILED'
              ) {
                uiStatus = 'SELESAI';
              }
            }
            merged.set(r.id, {
              examId: r.id,
              title: r.title,
              subjectName: r.subject_name,
              durationMinutes: r.duration_minutes,
              questionCount: loc?.question_count || r.current_package?.question_count || 0,
              startsAt: r.starts_at,
              endsAt: r.ends_at,
              uiStatus,
              needsUpdate: Boolean(
                loc && !att && r.current_package && loc.package_version < r.current_package.version,
              ),
              isLocalOnly: false,
            });
          }
        } catch {
          setIsOffline(true);
        }
      }

      // Always include locally downloaded exams even when offline
      for (const loc of localExams) {
        if (merged.has(loc.exam_id)) continue;
        const att = attemptMap.get(loc.exam_id);
        let uiStatus: StudentExamUiStatus = loc.status;
        if (att) {
          if (att.status === 'IN_PROGRESS') uiStatus = 'SEDANG_DIKERJAKAN';
          else if (att.status === 'SUSPENDED') uiStatus = 'TERKUNCI';
          else if (att.status !== 'NOT_STARTED' && att.status !== 'DOWNLOADED' && att.status !== 'READY') {
            uiStatus = 'SELESAI';
          }
        }
        merged.set(loc.exam_id, {
          examId: loc.exam_id,
          title: loc.title,
          subjectName: loc.subject_name,
          durationMinutes: Math.round(loc.duration_seconds / 60),
          questionCount: loc.question_count,
          startsAt: loc.starts_at,
          endsAt: loc.ends_at,
          uiStatus,
          needsUpdate: loc.needs_update === 1,
          isLocalOnly: true,
        });
      }

      setItems(Array.from(merged.values()));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat daftar ujian.');
    } finally {
      setLoading(false);
    }
  }, [session, showToast]);

  useFocusEffect(
    useCallback(() => {
      loadExams();
    }, [loadExams]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await loadExams();
    setRefreshing(false);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subjectName.toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (filter === 'READY') {
        return (
          item.uiStatus === 'SIAP_DIKERJAKAN' ||
          item.uiStatus === 'SEDANG_DIKERJAKAN' ||
          item.uiStatus === 'TERKUNCI'
        );
      }
      if (filter === 'PENDING') {
        return item.uiStatus === 'BELUM_DIUNDUH';
      }
      return true;
    });
  }, [items, query, filter]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.header}>
          <ThemedText type="hero">Daftar Ujian</ThemedText>
          <ThemedText type="small" themeColor="textMuted" style={styles.subtitle}>
            Pilih ujian untuk mengunduh paket atau memulai pengerjaan offline.
          </ThemedText>
        </View>

        {isOffline && (
          <View style={[styles.offlineBanner, { backgroundColor: theme.warningTint }]}>
            <Ionicons name="cloud-offline-outline" size={18} color={theme.warning} />
            <ThemedText type="caption" themeColor="warning" style={styles.offlineText}>
              Mode Offline aktif — menampilkan paket ujian yang sudah tersimpan di perangkat.
            </ThemedText>
          </View>
        )}

        {/* Search box */}
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surfaceGlass, borderColor: theme.surfaceBorder },
          ]}
        >
          <Ionicons name="search-outline" size={20} color={theme.textSoft} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Cari judul ujian atau mata pelajaran..."
            placeholderTextColor={theme.textSoft}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.textSoft} />
            </Pressable>
          )}
        </View>

        {/* Filter chips */}
        <View style={styles.chipRow}>
          {[
            { id: 'ALL', label: 'Semua' },
            { id: 'READY', label: 'Siap / Aktif' },
            { id: 'PENDING', label: 'Belum Diunduh' },
          ].map((c) => {
            const active = filter === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setFilter(c.id as typeof filter)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.surfaceBorder,
                  },
                ]}
              >
                <ThemedText
                  type="caption"
                  style={{ color: active ? theme.textOnPrimary : theme.textSecondary, fontWeight: '600' }}
                >
                  {c.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <StateView mode="loading" title="Memuat ujian yang ditugaskan..." />
        ) : error ? (
          <StateView
            mode="error"
            title="Gagal memuat daftar ujian"
            description={error}
            actionLabel="Coba Lagi"
            onAction={loadExams}
          />
        ) : filtered.length === 0 ? (
          <StateView
            mode={isOffline ? 'offline' : 'empty'}
            title={isOffline ? 'Belum ada paket tersimpan offline' : 'Tidak ada ujian ditemukan'}
            description={
              isOffline
                ? 'Hubungkan ke internet untuk mengunduh paket ujian yang ditugaskan kepada kelas Anda.'
                : 'Belum ada ujian yang cocok dengan pencarian atau ditugaskan ke kelas Anda.'
            }
            actionLabel="Muat Ulang"
            onAction={loadExams}
          />
        ) : (
          <View style={styles.list}>
            {filtered.map((item) => {
              const meta = STATUS_META[item.uiStatus];
              return (
                <Pressable
                  key={item.examId}
                  onPress={() => {
                    if (item.uiStatus === 'SEDANG_DIKERJAKAN' || item.uiStatus === 'TERKUNCI') {
                      router.push({
                        pathname: '/(student)/exam/[id]/room',
                        params: { id: item.examId },
                      });
                    } else if (item.uiStatus === 'SELESAI') {
                      router.push('/(student)/(tabs)/tasks');
                    } else {
                      router.push({
                        pathname: '/(student)/exam/[id]/detail',
                        params: { id: item.examId },
                      });
                    }
                  }}
                  style={({ pressed }) => [pressed && { opacity: 0.88 }]}
                >
                  <Card style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={[styles.docIcon, { backgroundColor: theme.primarySoft }]}>
                        <Ionicons name="document-text-outline" size={22} color={theme.primary} />
                      </View>
                      <View style={styles.cardBody}>
                        <ThemedText type="caption" themeColor="primary">
                          {item.subjectName}
                        </ThemedText>
                        <ThemedText type="subtitle" numberOfLines={2}>
                          {item.title}
                        </ThemedText>
                        <ThemedText type="caption" themeColor="textMuted" style={styles.metaText}>
                          {item.questionCount > 0 ? `${item.questionCount} soal • ` : ''}
                          {item.durationMinutes} menit
                        </ThemedText>
                      </View>
                    </View>

                    <View style={styles.cardBottom}>
                      <StatusBadge label={meta.label} tone={meta.tone} icon={meta.icon} />
                      {item.needsUpdate && (
                        <StatusBadge label="Perlu Pembaruan" tone="warning" icon="refresh" />
                      )}
                      <View style={styles.chevronRow}>
                        <ThemedText type="caption" themeColor="primary" style={{ fontWeight: '600' }}>
                          {item.uiStatus === 'BELUM_DIUNDUH'
                            ? 'Unduh Paket'
                            : item.uiStatus === 'SIAP_DIKERJAKAN'
                              ? 'Persiapan'
                              : item.uiStatus === 'SELESAI'
                                ? 'Buka Tugas'
                                : 'Lanjutkan'}
                        </ThemedText>
                        <Ionicons name="chevron-forward" size={16} color={theme.primary} />
                      </View>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: BottomTabInset + 20 },
  header: { marginBottom: 16 },
  subtitle: { marginTop: 4 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: Radius.md,
    marginBottom: 14,
  },
  offlineText: { flex: 1, marginLeft: 8, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: 14,
    height: 50,
    marginBottom: 12,
  },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 14 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  list: { gap: 14 },
  card: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  docIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardBody: { flex: 1 },
  metaText: { marginTop: 4 },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.3)',
    flexWrap: 'wrap',
    gap: 8,
  },
  chevronRow: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
});
