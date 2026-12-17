import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examEngineService } from '@/services/examEngineService';
import { GradientButton } from '@/components/GradientButton';
import { COLORS } from '@/components/DashboardParts';
import { copyOrShareText } from '@/utils/clipboard';
import type { ExamResultSummary } from '@/types/cbt-exam';

export default function RekapNilaiScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [results, setResults] = useState<ExamResultSummary[]>([]);

  const loadData = useCallback(async () => {
    try {
      setResults(await examEngineService.listExamResults());
    } finally {
      setLoading(false);
    }
  }, []);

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

  const avg =
    results.length > 0
      ? (results.reduce((acc, r) => acc + r.score, 0) / results.length).toFixed(1)
      : '—';

  const handleExportCsv = async () => {
    const header = 'NISN,Nama Siswa,Kelas,Ujian,Mapel,Benar,Total Soal,Nilai,Pelanggaran,Tanda Terima';
    const rows = results.map(
      (r) =>
        `"${r.student_nisn}","${r.student_name}","${r.kelas}","${r.exam_title}","${r.mapel}",${r.correct_count},${r.total_questions},${r.score},${r.violation_count},"${r.receipt_code}"`,
    );
    await copyOrShareText([header, ...rows].join('\n'), 'Rekap Nilai CBT');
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
            router.replace(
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
          Khusus Guru & Admin • Nilai tidak ditampilkan di aplikasi siswa
        </Text>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.sumValue}>{results.length}</Text>
            <Text style={styles.sumLabel}>Peserta Terkirim</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={[styles.sumValue, { color: COLORS.green }]}>{avg}</Text>
            <Text style={styles.sumLabel}>Rata-rata Nilai</Text>
          </View>
        </View>

        {results.length > 0 ? (
          <View style={{ marginBottom: 16 }}>
            <GradientButton text="Ekspor / Bagikan CSV Nilai" onPress={handleExportCsv} />
          </View>
        ) : null}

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
        ) : (
          results.map((r) => (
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
                  Benar {r.correct_count}/{r.total_questions} • Pelanggaran: {r.violation_count}
                </Text>
                <Text style={styles.receiptText}>{r.receipt_code}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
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
