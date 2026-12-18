import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { examEngineService } from '@/services/examEngineService';
import { copyOrShareText } from '@/utils/clipboard';
import { formatFriendlyError } from '@/utils/friendlyError';
import type { LocalAttemptRecord, LocalExamRecord } from '@/types/cbt-exam';

const FILTERS = ['Semua', 'Menunggu', 'Terkirim'] as const;
type FilterKey = (typeof FILTERS)[number];

const COLORS = {
  blue: '#0F6BFF',
  ink: '#172033',
  mute: '#64748B',
  background: '#F3F7FF',
  white: '#FFFFFF',
  green: '#16A36A',
  orange: '#D97706',
  red: '#DC2626',
};

export default function TugasScreen() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<FilterKey>('Semua');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [attempts, setAttempts] = useState<LocalAttemptRecord[]>([]);
  const [examMap, setExamMap] = useState<Record<string, LocalExamRecord>>({});
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      await examEngineService.syncPendingResetsForStudent(user?.id);
      const [atts, exams] = await Promise.all([
        examLocalRepository.listAllAttempts(),
        examLocalRepository.listLocalExams(),
      ]);
      const eMap: Record<string, LocalExamRecord> = {};
      for (const e of exams) eMap[e.exam_id] = e;
      setAttempts(atts);
      setExamMap(eMap);
    } catch (e) {
      setNotice({
        tone: 'err',
        text: formatFriendlyError(e, 'Gagal memuat daftar jawaban tersimpan.'),
      });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleSubmit = async (attemptId: string) => {
    setSyncingId(attemptId);
    setNotice(null);
    try {
      const res = await examEngineService.submitAttempt(attemptId, user);
      if (res.success && res.receipt) {
        setNotice({
          tone: 'ok',
          text: `Jawabanmu berhasil terkirim! Nomor bukti: ${res.receipt.receipt_code}`,
        });
      } else {
        setNotice({
          tone: 'err',
          text: res.error ?? 'Belum bisa mengirim jawaban. Pastikan internet sudah menyala ya.',
        });
      }
      await loadData();
    } catch (e) {
      setNotice({
        tone: 'err',
        text: formatFriendlyError(e, 'Belum bisa mengirim jawaban. Coba lagi sebentar ya.'),
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleCopyReceipt = async (code: string) => {
    const mode = await copyOrShareText(code, 'Tanda Terima Ujian CBT');
    setNotice({
      tone: 'ok',
      text: mode === 'copied' ? `Kode ${code} disalin.` : `Kode ${code} siap dibagikan.`,
    });
  };

  const filtered = attempts.filter((a) => {
    if (filter === 'Semua') return true;
    if (filter === 'Terkirim') return a.sync_status === 'SENT';
    return a.sync_status !== 'SENT';
  });

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.blue]} />}
      >
        <Text style={styles.title}>Kirim Jawaban</Text>
        <Text style={styles.subtitle}>
          Kirim hasil ujian yang sudah selesai dan simpan bukti pengirimannya
        </Text>

        {/* Filter Tabs */}
        <View style={styles.filterRow}>
          {FILTERS.map((item) => {
            const active = filter === item;
            return (
              <Pressable
                key={item}
                onPress={() => setFilter(item)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{item}</Text>
              </Pressable>
            );
          })}
        </View>

        {notice ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: notice.tone === 'ok' ? '#E8FBEF' : '#FEE2E2' },
            ]}
          >
            <Ionicons
              name={notice.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={notice.tone === 'ok' ? COLORS.green : COLORS.red}
            />
            <Text
              style={[
                styles.noticeText,
                { color: notice.tone === 'ok' ? COLORS.green : COLORS.red },
              ]}
            >
              {notice.text}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.blue} style={{ marginTop: 32 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cloud-done-outline" size={38} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada jawaban yang perlu dikirim</Text>
            <Text style={styles.emptyDesc}>
              Setelah kamu menyelesaikan ujian, hasilnya akan muncul di sini supaya bisa langsung dikirim saat internet menyala.
            </Text>
          </View>
        ) : (
          filtered.map((att) => {
            const exam = examMap[att.exam_id];
            const isSent = att.sync_status === 'SENT';
            const isWorking = att.status === 'IN_PROGRESS' || att.status === 'SUSPENDED';
            const statusColor = isSent
              ? COLORS.green
              : isWorking
                ? COLORS.blue
                : COLORS.orange;
            const statusLabel = isSent
              ? 'Terkirim'
              : isWorking
                ? 'Sedang Dikerjakan'
                : 'Menunggu Kirim';

            return (
              <View key={att.attempt_id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.iconBox}>
                    <Ionicons
                      name={isSent ? 'receipt-outline' : 'cloud-upload-outline'}
                      size={22}
                      color={statusColor}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardTitle}>{exam?.title ?? att.exam_id}</Text>
                    <Text style={styles.cardSub}>
                      {exam?.subject_name ?? 'Ujian'} •{' '}
                      {att.completed_at
                        ? new Date(att.completed_at).toLocaleString('id-ID')
                        : 'Belum selesai'}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: `${statusColor}1A` }]}>
                    <Text style={[styles.badgeText, { color: statusColor }]}>{statusLabel}</Text>
                  </View>
                </View>

                {isSent && att.receipt_code ? (
                  <View style={styles.receiptBox}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.receiptLabel}>BUKTI PENGIRIMAN</Text>
                      <Text style={styles.receiptCode}>{att.receipt_code}</Text>
                    </View>
                    <Pressable
                      onPress={() => handleCopyReceipt(att.receipt_code!)}
                      style={styles.copyBtn}
                    >
                      <Ionicons name="copy-outline" size={16} color={COLORS.green} />
                      <Text style={styles.copyText}>Salin</Text>
                    </Pressable>
                  </View>
                ) : !isWorking ? (
                  <Pressable
                    onPress={() => handleSubmit(att.attempt_id)}
                    disabled={syncingId === att.attempt_id}
                    style={[styles.sendBtn, syncingId === att.attempt_id && { opacity: 0.6 }]}
                  >
                    {syncingId === att.attempt_id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="send-outline" size={16} color="#FFFFFF" />
                    )}
                    <Text style={styles.sendBtnText}>
                      {syncingId === att.attempt_id ? 'Mengirim...' : 'Kirim Jawaban Sekarang'}
                    </Text>
                  </Pressable>
                ) : null}

                {att.last_sync_error && !isSent ? (
                  <Text style={styles.errSmall}>{att.last_sync_error}</Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  container: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 112 },
  title: { fontSize: 28, fontWeight: '800', color: COLORS.ink },
  subtitle: { fontSize: 13, color: COLORS.mute, marginTop: 4, marginBottom: 18 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EEFF',
  },
  filterPillActive: { backgroundColor: COLORS.blue, borderColor: COLORS.blue },
  filterText: { fontSize: 13, fontWeight: '600', color: COLORS.mute },
  filterTextActive: { color: '#FFFFFF' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  noticeText: { flex: 1, fontSize: 12, fontWeight: '700' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    marginTop: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink, marginTop: 12 },
  emptyDesc: { fontSize: 13, color: COLORS.mute, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F8FBFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  cardSub: { fontSize: 12, color: COLORS.mute, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  receiptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8FBEF',
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
  },
  receiptLabel: { fontSize: 10, fontWeight: '700', color: '#15803D', letterSpacing: 0.5 },
  receiptCode: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyText: { fontSize: 12, fontWeight: '700', color: COLORS.green },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.blue,
    marginTop: 14,
  },
  sendBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  errSmall: { fontSize: 11, color: COLORS.red, marginTop: 8 },
});
