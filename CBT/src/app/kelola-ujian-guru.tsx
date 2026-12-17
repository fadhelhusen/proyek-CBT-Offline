import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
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
import { QrTokenDisplayModal } from '@/components/QrTokenModal';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { COLORS } from '@/components/DashboardParts';
import { normalizeExamAccessToken } from '@/domain/validators';
import type { ExamCatalogItem } from '@/types/cbt-exam';

export default function KelolaUjianGuruScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [qrExam, setQrExam] = useState<ExamCatalogItem | null>(null);
  const [rotating, setRotating] = useState(false);

  // Modal atur token kustom (6 kode kapital)
  const [editExam, setEditExam] = useState<ExamCatalogItem | null>(null);
  const [customToken, setCustomToken] = useState('');
  const [customDuration, setCustomDuration] = useState('60');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await examEngineService.listExamCatalog({
        guruId: user?.role === 'guru' ? user.id : undefined,
      });
      setExams(list);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const handleRotate = async (ex: ExamCatalogItem) => {
    setRotating(true);
    try {
      const res = await examEngineService.setExamAccessToken({ examId: ex.id });
      const updated: ExamCatalogItem = {
        ...ex,
        accessTokenPlain: res.plainToken,
        accessTokenHash: res.tokenHash,
        accessTokenHint: res.tokenHint,
      };
      setQrExam(updated);
      await loadData();
    } finally {
      setRotating(false);
    }
  };

  const openCustomModal = (ex: ExamCatalogItem) => {
    setEditExam(ex);
    setCustomToken(ex.accessTokenPlain ?? '');
    setCustomDuration(String(ex.durasiMenit));
    setEditError('');
  };

  const handleSaveCustom = async () => {
    if (!editExam) return;
    setSaving(true);
    setEditError('');
    try {
      const res = await examEngineService.setExamAccessToken({
        examId: editExam.id,
        customToken: customToken.trim() || undefined,
        durasiMenit: Math.max(5, Number(customDuration) || 60),
      });
      const updated: ExamCatalogItem = {
        ...editExam,
        accessTokenPlain: res.plainToken,
        accessTokenHash: res.tokenHash,
        accessTokenHint: res.tokenHint,
      };
      setEditExam(null);
      setQrExam(updated);
      await loadData();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Gagal menyimpan token soal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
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

        <Text style={styles.title}>Token Soal & QR Code</Text>
        <Text style={styles.subtitle}>
          Kombinasi 6 kode huruf kapital & angka (misal KL7H55) • Bisa dipindai siswa lewat QR Code
        </Text>

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 32 }} />
        ) : (
          exams.map((ex) => (
            <View key={ex.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.examTitle}>{ex.judul}</Text>
                  <Text style={styles.examMeta}>
                    {ex.mapel} • Kelas {ex.kelas} • {ex.durasiMenit} menit
                  </Text>
                </View>
                <View style={styles.tokenBadge}>
                  <Text style={styles.tokenBadgeText}>{ex.accessTokenPlain ?? 'KL7H55'}</Text>
                </View>
              </View>

              <View style={styles.btnRow}>
                <Pressable style={styles.primarySmall} onPress={() => setQrExam(ex)}>
                  <Ionicons name="qr-code-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primarySmallText}>Tampilkan QR Code</Text>
                </Pressable>
                <Pressable style={styles.outlineSmall} onPress={() => openCustomModal(ex)}>
                  <Ionicons name="create-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.outlineSmallText}>Atur Token</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {qrExam ? (
        <QrTokenDisplayModal
          visible={Boolean(qrExam)}
          examId={qrExam.id}
          examTitle={qrExam.judul}
          subjectName={`${qrExam.mapel} • Kelas ${qrExam.kelas}`}
          token={qrExam.accessTokenPlain ?? 'KL7H55'}
          onClose={() => setQrExam(null)}
          onRotate={() => handleRotate(qrExam)}
          rotating={rotating}
        />
      ) : null}

      <Modal visible={Boolean(editExam)} transparent animationType="fade" onRequestClose={() => setEditExam(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Atur Token Soal (6 Kode Kapital)</Text>
            <Text style={styles.modalSub}>{editExam?.judul}</Text>

            <View style={{ marginTop: 14 }}>
              <InputField
                label="Token Soal (kosongkan untuk acak otomatis)"
                placeholder="Contoh: KL7H55"
                value={customToken}
                onChangeText={(v) => {
                  setCustomToken(normalizeExamAccessToken(v));
                  setEditError('');
                }}
                error={editError}
              />
              <InputField
                label="Durasi Ujian (menit)"
                placeholder="60"
                keyboardType="numeric"
                value={customDuration}
                onChangeText={setCustomDuration}
              />
            </View>

            <View style={{ gap: 10, marginTop: 8 }}>
              <GradientButton
                text={saving ? 'Menyimpan...' : 'Simpan & Tampilkan QR'}
                onPress={handleSaveCustom}
              />
              <Pressable onPress={() => setEditExam(null)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
    marginBottom: 14,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  examTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  examMeta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  tokenBadge: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  tokenBadgeText: { fontSize: 14, fontWeight: '800', color: COLORS.primary, letterSpacing: 2 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primarySmall: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primarySmallText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  outlineSmall: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  outlineSmallText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 22 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  modalSub: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  cancelBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
});
