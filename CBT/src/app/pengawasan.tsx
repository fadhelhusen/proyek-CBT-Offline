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
import { faceAiService } from '@/services/faceAiService';
import { GradientButton } from '@/components/GradientButton';
import { COLORS } from '@/components/DashboardParts';
import { copyOrShareText } from '@/utils/clipboard';
import type { ExamCatalogItem, UnlockTokenRecord, ViolationAuditRecord } from '@/types/cbt-exam';

export default function PengawasanScreen() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [faceVerified, setFaceVerified] = useState(isAdmin);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('*');
  const [tokens, setTokens] = useState<UnlockTokenRecord[]>([]);
  const [violations, setViolations] = useState<ViolationAuditRecord[]>([]);
  const [issuing, setIssuing] = useState(false);
  const [latestPlain, setLatestPlain] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [examList, tokList, violList, faceStat] = await Promise.all([
        examEngineService.listExamCatalog({ guruId: user.role === 'guru' ? user.id : undefined }),
        examEngineService.listUnlockTokens(),
        examEngineService.listViolationAudit(),
        isAdmin
          ? Promise.resolve({ verified: true })
          : faceAiService.getProctorVerificationStatus(user.id),
      ]);
      setExams(examList);
      setTokens(tokList);
      setViolations(violList);
      setFaceVerified(faceStat.verified);
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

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

  const handleIssueUnlockToken = async () => {
    if (!user || !faceVerified) return;
    setIssuing(true);
    setNotice('');
    try {
      const targetExam = exams.find((e) => e.id === selectedExamId);
      const res = await examEngineService.issueUnlockToken({
        examId: selectedExamId,
        examTitle: targetExam?.judul ?? 'Semua Ujian',
        issuer: user,
        expiresInHours: 12,
      });
      setLatestPlain(res.plaintextToken);
      setNotice('Token Sesi Kunci 6 angka berhasil diterbitkan (sekali pakai, berlaku 12 jam).');
      await loadData();
    } finally {
      setIssuing(false);
    }
  };

  const handleCopy = async (code: string) => {
    const mode = await copyOrShareText(code, 'Token Sesi Kunci CBT (6 Angka)');
    setNotice(mode === 'copied' ? `Token ${code} disalin.` : `Token ${code} dibagikan.`);
  };

  const handleExportViolations = async () => {
    const header = 'Waktu,Siswa,Ujian,Event,Keterangan';
    const rows = violations.map(
      (v) =>
        `"${v.occurred_at}","${v.student_name}","${v.exam_title}","${v.event_type}","${v.reason}"`,
    );
    await copyOrShareText([header, ...rows].join('\n'), 'Log Proctoring CBT');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <Pressable
          onPress={() => router.replace((isAdmin ? '/dashboard-admin' : '/dashboard-guru') as Href)}
          style={styles.backRow}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          <Text style={styles.backText}>Kembali</Text>
        </Pressable>

        <Text style={styles.title}>Pengawasan & Token Kunci</Text>
        <Text style={styles.subtitle}>
          Token Sesi Kunci memakai 6 digit angka saja (sekali pakai, tersimpan SHA-256)
        </Text>

        {/* Kartu Penerbitan Token Sesi Kunci 6 Angka */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Terbitkan Token Sesi Kunci (6 Angka)</Text>
            <View style={[styles.badge, { backgroundColor: faceVerified ? '#E8FBEF' : '#FEE2E2' }]}>
              <Text style={[styles.badgeText, { color: faceVerified ? '#16A34A' : '#DC2626' }]}>
                {faceVerified ? 'Siap Terbitkan' : 'Perlu Face AI'}
              </Text>
            </View>
          </View>

          {!faceVerified ? (
            <View style={styles.gateBox}>
              <Text style={styles.gateText}>
                Sesuai kebijakan keamanan, Guru wajib lolos Verifikasi Wajah Pengawas (AI On-Device) terlebih dahulu sebelum menerbitkan Token Sesi Kunci 6 angka.
              </Text>
              <View style={{ marginTop: 12 }}>
                <GradientButton
                  text="Buka Verifikasi Wajah Pengawas"
                  onPress={() => router.push('/verifikasi-wajah' as Href)}
                />
              </View>
            </View>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Berlaku untuk ujian:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
                <Pressable
                  onPress={() => setSelectedExamId('*')}
                  style={[styles.chip, selectedExamId === '*' && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selectedExamId === '*' && { color: '#FFFFFF' }]}>
                    Semua Ujian
                  </Text>
                </Pressable>
                {exams.map((ex) => (
                  <Pressable
                    key={ex.id}
                    onPress={() => setSelectedExamId(ex.id)}
                    style={[styles.chip, selectedExamId === ex.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selectedExamId === ex.id && { color: '#FFFFFF' }]}>
                      {ex.judul}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={{ marginTop: 8 }}>
                <GradientButton
                  text={issuing ? 'Menerbitkan...' : '+ Buat Token Sesi Kunci (6 Angka)'}
                  onPress={handleIssueUnlockToken}
                />
              </View>
            </>
          )}

          {latestPlain ? (
            <View style={styles.plainBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.plainLabel}>TOKEN SESI KUNCI (TAMPIL SEKALI)</Text>
                <Pressable onPress={() => handleCopy(latestPlain)} style={styles.copyPill}>
                  <Ionicons name="copy-outline" size={14} color="#16A34A" />
                  <Text style={styles.copyPillText}>Salin</Text>
                </Pressable>
              </View>
              <Text style={styles.plainCode}>{latestPlain}</Text>
              <Text style={styles.plainHint}>
                Berikan 6 angka ini kepada siswa yang sesinya terkunci. Hash SHA-256 otomatis tersinkron ke perangkat.
              </Text>
            </View>
          ) : null}

          {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
        </View>

        {/* Daftar Token Aktif */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Riwayat Token Sesi Kunci Aktif ({tokens.length})</Text>
          {tokens.length === 0 ? (
            <Text style={styles.emptySmall}>Belum ada token sesi kunci aktif.</Text>
          ) : (
            tokens.slice(0, 8).map((t) => (
              <View key={t.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{t.exam_title ?? 'Semua Ujian'}</Text>
                  <Text style={styles.rowSub}>
                    Hash: {t.token_hash.slice(0, 14)}... • Oleh {t.issued_by_name}
                  </Text>
                </View>
                <View style={styles.badgeSoft}>
                  <Text style={styles.badgeSoftText}>6 Angka</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Log Pelanggaran Proctoring */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Log Proctoring ({violations.length})</Text>
            {violations.length > 0 ? (
              <Pressable onPress={handleExportViolations} style={styles.exportBtn}>
                <Ionicons name="share-outline" size={15} color={COLORS.primary} />
                <Text style={styles.exportText}>CSV</Text>
              </Pressable>
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
          ) : violations.length === 0 ? (
            <Text style={styles.emptySmall}>
              Belum ada pelanggaran tercatat. Log akan muncul setelah siswa keluar aplikasi / menyalakan internet saat ujian.
            </Text>
          ) : (
            violations.map((v) => (
              <View key={v.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {v.student_name} • {v.event_type}
                  </Text>
                  <Text style={styles.rowSub}>
                    {v.exam_title} • {v.reason}
                  </Text>
                  <Text style={styles.rowTime}>
                    {new Date(v.occurred_at).toLocaleString('id-ID')}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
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
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  gateBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  gateText: { fontSize: 12, color: '#991B1B', lineHeight: 18 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
  },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  plainBox: {
    backgroundColor: '#E8FBEF',
    borderRadius: 16,
    padding: 16,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  plainLabel: { fontSize: 10, fontWeight: '800', color: '#15803D', letterSpacing: 0.6 },
  plainCode: { fontSize: 32, fontWeight: '800', color: '#0F172A', letterSpacing: 8, marginTop: 6 },
  plainHint: { fontSize: 11, color: '#166534', marginTop: 6, lineHeight: 16 },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  copyPillText: { fontSize: 11, fontWeight: '700', color: '#16A34A' },
  noticeText: { fontSize: 12, color: '#16A34A', fontWeight: '600', marginTop: 10 },
  emptySmall: { fontSize: 12, color: COLORS.muted, marginTop: 10, lineHeight: 18 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    marginTop: 8,
  },
  rowTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  rowSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  rowTime: { fontSize: 11, color: '#94A3B8', marginTop: 2 },
  badgeSoft: { backgroundColor: '#EAF2FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  badgeSoftText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  exportText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
});
