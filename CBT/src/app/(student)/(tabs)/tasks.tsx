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
import { useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { BottomTabInset, Radius } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { syncService } from '@/services/syncService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import type { LocalAttemptRecord, LocalExamRecord } from '@/types/educbt';
import { copyOrShareText } from '@/utils/clipboard';

interface CompletedItem {
  attempt: LocalAttemptRecord;
  exam: LocalExamRecord | null;
}

/**
 * Compact, grouped Sync Queue & Completed Exams view.
 * Designed to stay clean and scannable even with dozens of completed exams.
 */
export default function StudentTasksSyncScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const [items, setItems] = useState<CompletedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'ALL' | 'PENDING' | 'SENT'>('ALL');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadCompleted = useCallback(async () => {
    const schoolId = session?.activeMembership?.school_id;
    if (schoolId) {
      try {
        const net = await NetInfo.fetch();
        if (net.isConnected && net.isInternetReachable !== false) {
          const resets = await academicService.listMyExamResets(schoolId);
          await examLocalRepository.applyServerExamResets(resets);
        }
      } catch {
        // Offline safe
      }
    }

    const [attempts, exams] = await Promise.all([
      examLocalRepository.listAllAttempts(),
      examLocalRepository.listLocalExams(),
    ]);
    const examMap = new Map(exams.map((e) => [e.exam_id, e]));
    const completed = attempts
      .filter((a) => a.status !== 'IN_PROGRESS' && a.status !== 'SUSPENDED')
      .map((attempt) => ({ attempt, exam: examMap.get(attempt.exam_id) ?? null }));
    setItems(completed);
    setLoading(false);
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      loadCompleted();
    }, [loadCompleted]),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(({ exam }) => {
      if (!q) return true;
      const title = (exam?.title ?? '').toLowerCase();
      const subj = (exam?.subject_name ?? '').toLowerCase();
      return title.includes(q) || subj.includes(q);
    });
  }, [items, query]);

  const pendingItems = useMemo(
    () => filtered.filter((i) => i.attempt.sync_status !== 'SENT'),
    [filtered],
  );
  const sentItems = useMemo(
    () => filtered.filter((i) => i.attempt.sync_status === 'SENT'),
    [filtered],
  );

  async function handleSyncSingle(attemptId: string) {
    setBanner(null);
    setSyncingId(attemptId);
    const outcome = await syncService.submitSingleAttempt(attemptId);
    setSyncingId(null);
    const msg = outcome.success
      ? `Synced. Receipt: ${outcome.receipt?.receipt_code}`
      : outcome.error ?? 'Sync gagal. Data lokal tetap aman.';
    setBanner({
      type: outcome.success ? 'success' : 'error',
      text: msg,
    });
    showToast({ tone: outcome.success ? 'success' : 'error', message: msg });
    await loadCompleted();
  }

  async function handleSyncAll() {
    setBanner(null);
    setSyncingAll(true);
    const results = await syncService.syncAllPendingAttempts();
    setSyncingAll(false);
    const ok = results.filter((r) => r.success).length;
    const fail = results.length - ok;
    const msg = `Batch sync selesai: ${ok} terkirim, ${fail} gagal.`;
    setBanner({
      type: fail === 0 ? 'success' : 'error',
      text: msg,
    });
    showToast({ tone: fail === 0 ? 'success' : 'warning', message: msg });
    await loadCompleted();
  }

  async function handleCopyReceipt(code: string) {
    const mode = await copyOrShareText(code, 'Receipt Sync EduCBT');
    showToast({
      tone: 'success',
      message: mode === 'copied' ? `Receipt ${code} disalin.` : `Receipt ${code} dibagikan.`,
    });
  }

  const showPendingSection = tab === 'ALL' || tab === 'PENDING';
  const showSentSection = tab === 'ALL' || tab === 'SENT';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadCompleted();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={styles.flex1}>
            <ThemedText type="hero">Tugas & Sync</ThemedText>
            <ThemedText type="caption" themeColor="textMuted">
              Total {items.length} selesai • {pendingItems.length} belum kirim • {sentItems.length}{' '}
              terkirim
            </ThemedText>
          </View>
          {pendingItems.length > 0 && (
            <Pressable
              onPress={handleSyncAll}
              disabled={syncingAll}
              style={[styles.syncAllBtn, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
              <ThemedText type="caption" style={styles.syncAllText}>
                {syncingAll ? 'Syncing...' : `Sync All (${pendingItems.length})`}
              </ThemedText>
            </Pressable>
          )}
        </View>

        {/* Compact Search */}
        <View
          style={[
            styles.searchBar,
            { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.textSoft} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Cari ujian atau mapel..."
            placeholderTextColor={theme.textSoft}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={theme.textSoft} />
            </Pressable>
          )}
        </View>

        {/* Segmented Group Tabs */}
        <View style={styles.segmentRow}>
          {[
            { id: 'ALL', label: `Semua (${filtered.length})` },
            { id: 'PENDING', label: `Belum Dikirim (${pendingItems.length})` },
            { id: 'SENT', label: `Terkirim (${sentItems.length})` },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id as typeof tab)}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.surfaceBorder,
                  },
                ]}
              >
                <ThemedText
                  type="caption"
                  style={{
                    color: active ? theme.textOnPrimary : theme.textSecondary,
                    fontWeight: '600',
                  }}
                >
                  {item.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        {banner && (
          <View
            style={[
              styles.banner,
              { backgroundColor: banner.type === 'success' ? theme.successTint : theme.dangerTint },
            ]}
          >
            <ThemedText
              type="caption"
              themeColor={banner.type === 'success' ? 'success' : 'danger'}
              style={{ fontWeight: '600' }}
            >
              {banner.text}
            </ThemedText>
          </View>
        )}

        {loading ? (
          <StateView mode="loading" title="Memuat daftar ujian selesai..." />
        ) : items.length === 0 ? (
          <StateView
            mode="empty"
            title="Belum ada ujian selesai"
            description="Ujian yang telah diselesaikan secara offline akan muncul dan dikelompokkan di sini."
          />
        ) : (
          <>
            {/* GROUP 1: BELUM DIKIRIM */}
            {showPendingSection && (
              <Card style={styles.groupCard}>
                <View style={styles.groupHeader}>
                  <ThemedText type="smallBold">
                    Belum Dikirim ({pendingItems.length})
                  </ThemedText>
                  <StatusBadge
                    label="Queue"
                    tone={pendingItems.length > 0 ? 'warning' : 'neutral'}
                    icon="time-outline"
                  />
                </View>

                {pendingItems.length === 0 ? (
                  <ThemedText type="caption" themeColor="textMuted" style={styles.emptyGroup}>
                    Tidak ada antrean yang menunggu sinkronisasi.
                  </ThemedText>
                ) : (
                  pendingItems.map(({ attempt, exam }) => {
                    const isFailed = attempt.sync_status === 'FAILED';
                    return (
                      <View
                        key={attempt.attempt_id}
                        style={[styles.compactRow, { borderTopColor: theme.surfaceBorder }]}
                      >
                        <View style={styles.flex1}>
                          <ThemedText type="smallBold" numberOfLines={1}>
                            {exam?.title ?? 'Ujian'}
                          </ThemedText>
                          <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                            {exam?.subject_name ?? '-'} •{' '}
                            {attempt.completed_at
                              ? new Date(attempt.completed_at).toLocaleDateString('id-ID')
                              : '-'}
                          </ThemedText>
                          {isFailed && !!attempt.last_sync_error && (
                            <ThemedText type="caption" themeColor="danger" numberOfLines={1}>
                              Error: {attempt.last_sync_error}
                            </ThemedText>
                          )}
                        </View>
                        <Pressable
                          onPress={() => handleSyncSingle(attempt.attempt_id)}
                          disabled={syncingId === attempt.attempt_id}
                          style={[
                            styles.rowActionBtn,
                            { backgroundColor: isFailed ? theme.dangerTint : theme.primarySoft },
                          ]}
                        >
                          <ThemedText
                            type="caption"
                            themeColor={isFailed ? 'danger' : 'primary'}
                            style={{ fontWeight: '700' }}
                          >
                            {syncingId === attempt.attempt_id
                              ? '...'
                              : isFailed
                                ? 'Retry'
                                : 'Kirim'}
                          </ThemedText>
                        </Pressable>
                      </View>
                    );
                  })
                )}
              </Card>
            )}

            {/* GROUP 2: SUDAH DIKIRIM */}
            {showSentSection && (
              <Card style={styles.groupCard}>
                <View style={styles.groupHeader}>
                  <ThemedText type="smallBold">Sudah Dikirim ({sentItems.length})</ThemedText>
                  <StatusBadge label="Synced" tone="success" icon="checkmark-done" />
                </View>

                {sentItems.length === 0 ? (
                  <ThemedText type="caption" themeColor="textMuted" style={styles.emptyGroup}>
                    Belum ada ujian yang tersinkronisasi ke server.
                  </ThemedText>
                ) : (
                  sentItems.map(({ attempt, exam }) => (
                    <View
                      key={attempt.attempt_id}
                      style={[styles.compactRow, { borderTopColor: theme.surfaceBorder }]}
                    >
                      <View style={styles.flex1}>
                        <ThemedText type="smallBold" numberOfLines={1}>
                          {exam?.title ?? 'Ujian'}
                        </ThemedText>
                        <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                          {exam?.subject_name ?? '-'} • Receipt:{' '}
                          {attempt.receipt_code ?? 'Verified'}
                        </ThemedText>
                      </View>
                      <View style={styles.sentRight}>
                        {!!attempt.receipt_code && (
                          <Pressable
                            onPress={() => handleCopyReceipt(attempt.receipt_code!)}
                            style={[styles.copyChip, { backgroundColor: theme.backgroundElement }]}
                            accessibilityRole="button"
                            accessibilityLabel={`Salin receipt ${attempt.receipt_code}`}
                          >
                            <Ionicons name="copy-outline" size={14} color={theme.textSecondary} />
                            <ThemedText type="caption" themeColor="textSecondary" style={styles.copyChipText}>
                              Copy
                            </ThemedText>
                          </Pressable>
                        )}
                        <Ionicons name="checkmark-circle" size={20} color={theme.success} />
                      </View>
                    </View>
                  ))
                )}
              </Card>
            )}

            {pendingItems.length > 0 && (
              <GradientButton
                text={`Kirim Semua Antrean (${pendingItems.length})`}
                icon="cloud-upload-outline"
                loading={syncingAll}
                onPress={handleSyncAll}
              />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: BottomTabInset + 20 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  flex1: { flex: 1 },
  syncAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  syncAllText: { color: '#FFFFFF', fontWeight: '700', marginLeft: 6 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14 },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  segmentBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  banner: { padding: 10, borderRadius: Radius.md, marginBottom: 12 },
  groupCard: { padding: 14, marginBottom: 14 },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyGroup: { paddingVertical: 8 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  rowActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  sentRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  copyChipText: { fontWeight: '600' },
});
