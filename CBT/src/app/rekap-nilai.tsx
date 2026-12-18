import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examEngineService } from '@/services/examEngineService';
import { GradientButton } from '@/components/GradientButton';
import { ResetStudentExamModal } from '@/components/ResetStudentExamModal';
import { COLORS } from '@/components/DashboardParts';
import { konfirmasiHapus, tampilkanGalat } from '@/lib/dialog';
import { copyOrShareText } from '@/utils/clipboard';
import { formatFriendlyError } from '@/utils/friendlyError';
import type { ExamResultSummary } from '@/types/cbt-exam';

export default function RekapNilaiScreen() {
  const { user } = useAuth();
  const isGuru = user?.role === 'guru';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [results, setResults] = useState<ExamResultSummary[]>([]);
  const [cari, setCari] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [notice, setNotice] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    setErrMsg('');
    try {
      setResults(
        await examEngineService.listExamResults({
          mapel: isGuru ? user?.mapel ?? '__NO_MAPEL__' : undefined,
        }),
      );
    } catch (e) {
      setErrMsg(formatFriendlyError(e, 'Gagal memuat rekap nilai.'));
    } finally {
      setLoading(false);
    }
  }, [isGuru, user]);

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

  const filteredResults = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.student_name.toLowerCase().includes(q) ||
        r.student_nisn.toLowerCase().includes(q) ||
        r.exam_title.toLowerCase().includes(q) ||
        r.kelas.toLowerCase().includes(q) ||
        r.mapel.toLowerCase().includes(q),
    );
  }, [results, cari]);

  const avg =
    filteredResults.length > 0
      ? (filteredResults.reduce((acc, r) => acc + r.score, 0) / filteredResults.length).toFixed(1)
      : '—';

  const handleResetResult = (r: ExamResultSummary) => {
    if (!r.student_id) {
      setResetModalOpen(true);
      return;
    }
    konfirmasiHapus(
      'Reset Ujian Siswa',
      `Reset hasil ujian "${r.exam_title}" milik ${r.student_name} (Nilai ${r.score}) agar siswa dapat mengerjakan ulang?`,
      async () => {
        try {
          await examEngineService.resetStudentExamAttempt({
            examId: r.exam_id,
            studentId: r.student_id,
            studentName: r.student_name,
          });
          setNotice(`Ujian "${r.exam_title}" untuk ${r.student_name} berhasil direset.`);
          await loadData();
        } catch (e) {
          tampilkanGalat('Gagal mereset ujian', formatFriendlyError(e));
        }
      },
    );
  };

  const handleExportCsv = async () => {
    try {
      const header = 'NISN,Nama Siswa,Kelas,Ujian,Mapel,Benar,Total Soal,Nilai,Pelanggaran,Tanda Terima';
      const rows = results.map(
        (r) =>
          `"${r.student_nisn}","${r.student_name}","${r.kelas}","${r.exam_title}","${r.mapel}",${r.correct_count},${r.total_questions},${r.score},${r.violation_count},"${r.receipt_code}"`,
      );
      await copyOrShareText([header, ...rows].join('\n'), 'Rekap Nilai CBT');
    } catch {
      setErrMsg('Gagal membagikan daftar nilai.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <Pressable
          onPress={() =>
            router.navigate(
              (user?.role === 'admin' ? '/dashboard-admin' : '/dashboard-guru') as Href,
            )
          }
          style={styles.backRow}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          <Text style={styles.backText}>Kembali</Text>
        </Pressable>

        <Text style={styles.title}>Rekap Nilai Ujian</Text>
        <Text style={styles.subtitle}>
          Hasil nilai hanya bisa dilihat oleh Guru dan Admin sekolah
        </Text>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.sumValue}>{filteredResults.length}</Text>
            <Text style={styles.sumLabel}>Siswa Selesai</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={[styles.sumValue, { color: COLORS.green }]}>{avg}</Text>
            <Text style={styles.sumLabel}>Rata-rata Nilai</Text>
          </View>
        </View>

        <Pressable onPress={() => setResetModalOpen(true)} style={styles.resetBannerBtn}>
          <Ionicons name="refresh-circle-outline" size={20} color="#DC2626" />
          <View style={{ flex: 1 }}>
            <Text style={styles.resetBannerTitle}>Reset Ujian Siswa</Text>
            <Text style={styles.resetBannerSub}>
              Reset siswa yang sedang mengerjakan maupun yang sudah selesai
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#DC2626" />
        </Pressable>

        {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}

        {results.length > 0 ? (
          <>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={16} color={COLORS.muted} />
              <TextInput
                value={cari}
                onChangeText={setCari}
                placeholder="Cari nama siswa, NISN, ujian, atau kelas..."
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
              />
              {!!cari && (
                <Pressable onPress={() => setCari('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color="#94A3B8" />
                </Pressable>
              )}
            </View>
            <View style={{ marginBottom: 16 }}>
              <GradientButton text="Bagikan Daftar Nilai" onPress={handleExportCsv} />
            </View>
          </>
        ) : null}

        {errMsg ? <Text style={styles.errText}>{errMsg}</Text> : null}

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 28 }} />
        ) : results.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="bar-chart-outline" size={38} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada hasil masuk</Text>
            <Text style={styles.emptyDesc}>
              Hasil penilaian akan tampil otomatis setelah siswa mengirim jawaban dari menu Tugas.
            </Text>
          </View>
        ) : filteredResults.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="search-outline" size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Data tidak ditemukan</Text>
            <Text style={styles.emptyDesc}>
              Coba kata kunci lain untuk mencari nama siswa, NISN, atau kelas.
            </Text>
          </View>
        ) : (
          filteredResults.map((r) => (
            <View key={r.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.studentName}>{r.student_name}</Text>
                  <Text style={styles.meta}>
                    {r.student_nisn} • Kelas {r.kelas} • {r.exam_title}
                  </Text>
                </View>
                <View style={styles.scorePill}>
                  <Text style={styles.scoreText}>{r.score}</Text>
                </View>
              </View>
              <View style={styles.footerRow}>
                <Text style={styles.smallMeta}>
                  Benar {r.correct_count}/{r.total_questions} • Catatan: {r.violation_count}
                </Text>
                <Pressable onPress={() => handleResetResult(r)} style={styles.resetMiniBtn}>
                  <Ionicons name="refresh-outline" size={13} color="#DC2626" />
                  <Text style={styles.resetMiniText}>Reset</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <ResetStudentExamModal
        visible={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onResetDone={() => {
          loadData();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 22, paddingBottom: 48 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: COLORS.text, marginLeft: 8 },
  title: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 18 },
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  summaryCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  sumValue: { fontSize: 28, fontWeight: '800', color: COLORS.primary },
  sumLabel: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  errText: { fontSize: 12, fontWeight: '600', color: '#DC2626', marginBottom: 12 },
  noticeText: { fontSize: 12, fontWeight: '700', color: '#15803D', marginBottom: 12 },
  resetBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 16,
    padding: 13,
    marginBottom: 14,
  },
  resetBannerTitle: { fontSize: 13, fontWeight: '800', color: '#B91C1C' },
  resetBannerSub: { fontSize: 11, color: '#DC2626', marginTop: 1 },
  resetMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  resetMiniText: { fontSize: 11, fontWeight: '700', color: '#DC2626' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 26, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 10 },
  emptyDesc: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  studentName: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  scorePill: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
  },
  scoreText: { fontSize: 18, fontWeight: '800', color: COLORS.primary },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  smallMeta: { fontSize: 11, color: '#475569' },
  receiptText: { fontSize: 11, fontWeight: '700', color: COLORS.green },
});
