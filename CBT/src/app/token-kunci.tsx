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
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { COLORS } from '@/components/DashboardParts';
import { copyOrShareText } from '@/utils/clipboard';
import type { ExamCatalogItem, UnlockTokenRecord } from '@/types/cbt-exam';

export default function TokenKunciAdminScreen() {
  const { user, initializing } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('*');
  const [note, setNote] = useState('');
  const [tokens, setTokens] = useState<UnlockTokenRecord[]>([]);
  const [issuing, setIssuing] = useState(false);
  const [latestPlain, setLatestPlain] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [examList, tokList] = await Promise.all([
        examEngineService.listExamCatalog(),
        examEngineService.listUnlockTokens(),
      ]);
      setExams(examList);
      setTokens(tokList);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isAdmin) loadData();
    }, [isAdmin, loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleIssue = async () => {
    if (!user) return;
    setIssuing(true);
    setNotice('');
    try {
      const targetExam = exams.find((e) => e.id === selectedExamId);
      const res = await examEngineService.issueUnlockToken({
        examId: selectedExamId,
        examTitle: targetExam?.judul ?? 'Semua Ujian',
        issuer: user,
        note: note.trim() || 'Token sesi kunci diterbitkan Admin',
        expiresInHours: 12,
      });
      setLatestPlain(res.plaintextToken);
      setNote('');
      setNotice('Token Sesi Kunci 6 angka berhasil dibuat & hash SHA-256 tersimpan.');
      await loadData();
    } finally {
      setIssuing(false);
    }
  };

  const handleCopy = async (code: string) => {
    const mode = await copyOrShareText(code, 'Token Sesi Kunci Admin (6 Angka)');
    setNotice(mode === 'copied' ? `Token ${code} disalin.` : `Token ${code} dibagikan.`);
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.muted}>Halaman ini khusus akun Admin.</Text>
          <Pressable onPress={() => router.replace('/login' as Href)} style={{ marginTop: 14 }}>
            <Text style={styles.back}>Login ulang</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <Pressable
          onPress={() => router.replace('/dashboard-admin' as Href)}
          hitSlop={10}
          style={{ marginBottom: 14 }}
        >
          <Text style={styles.back}>‹ Kembali ke Dashboard Admin</Text>
        </Pressable>

        <Text style={styles.title}>Token Sesi Kunci</Text>
        <Text style={styles.subtitle}>
          Generate 6 kode angka saja (single-use, TTL 12 jam) untuk membuka sesi ujian siswa yang terkunci
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Buat Token Baru (6 Angka)</Text>

          <Text style={styles.label}>Target Ujian</Text>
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

          <InputField
            label="Catatan (opsional)"
            placeholder="Misal: Ruang Lab 1 - Sesi Pagi"
            value={note}
            onChangeText={setNote}
          />

          <GradientButton
            text={issuing ? 'Membuat Token...' : '+ Generate Token 6 Angka'}
            onPress={handleIssue}
          />

          {latestPlain ? (
            <View style={styles.plainBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.plainLabel}>KODE TOKEN (TAMPIL SEKALI)</Text>
                <Pressable onPress={() => handleCopy(latestPlain)} style={styles.copyBtn}>
                  <Ionicons name="copy-outline" size={14} color="#16A34A" />
                  <Text style={styles.copyText}>Salin</Text>
                </Pressable>
              </View>
              <Text style={styles.plainCode}>{latestPlain}</Text>
              <Text style={styles.plainHint}>
                Hanya hash SHA-256 yang disimpan di database. Berikan 6 angka ini kepada pengawas/siswa saat membuka sesi terkunci.
              </Text>
            </View>
          ) : null}

          {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Token Aktif ({tokens.length})</Text>
          {loading ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
          ) : tokens.length === 0 ? (
            <Text style={styles.emptySmall}>Belum ada token sesi kunci aktif.</Text>
          ) : (
            tokens.map((t) => (
              <View key={t.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{t.exam_title ?? 'Semua Ujian'}</Text>
                  <Text style={styles.rowSub}>
                    {t.note} • Oleh {t.issued_by_name} ({t.issued_by_role})
                  </Text>
                  <Text style={styles.rowHash}>
                    SHA-256: {t.token_hash.slice(0, 18)}... • Berlaku s/d{' '}
                    {new Date(t.expires_at).toLocaleTimeString('id-ID')}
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  scroll: { padding: 22, paddingBottom: 48 },
  back: { fontSize: 15, fontWeight: '600', color: COLORS.primary },
  muted: { fontSize: 13, color: COLORS.muted },
  title: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 18, lineHeight: 19 },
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
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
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
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  plainLabel: { fontSize: 10, fontWeight: '800', color: '#15803D', letterSpacing: 0.6 },
  plainCode: { fontSize: 34, fontWeight: '800', color: '#0F172A', letterSpacing: 8, marginTop: 6 },
  plainHint: { fontSize: 11, color: '#166534', marginTop: 6, lineHeight: 16 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  copyText: { fontSize: 11, fontWeight: '700', color: '#16A34A' },
  noticeText: { fontSize: 12, fontWeight: '600', color: '#16A34A', marginTop: 10 },
  emptySmall: { fontSize: 12, color: COLORS.muted, marginTop: 6 },
  row: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    marginTop: 6,
  },
  rowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  rowSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  rowHash: { fontSize: 11, color: '#94A3B8', marginTop: 2 },
});
