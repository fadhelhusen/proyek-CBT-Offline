import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { validateQuestionInput } from '@/domain/validators';
import { konfirmasiHapus } from '@/lib/dialog';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { COLORS } from '@/components/DashboardParts';
import type { AnswerOption, BankSoalItem, ExamCatalogItem } from '@/types/cbt-exam';

const OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D'];

export default function BankSoalScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<BankSoalItem[]>([]);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [lastDeleted, setLastDeleted] = useState<BankSoalItem | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BankSoalItem | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  const [mapel, setMapel] = useState(user?.mapel ?? 'Matematika');
  const [kelas, setKelas] = useState('X-A');
  const [questionText, setQuestionText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correct, setCorrect] = useState<AnswerOption>('A');
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [soalList, examList] = await Promise.all([
        examEngineService.listBankSoal({ guruId: user?.role === 'guru' ? user.id : undefined }),
        examEngineService.listExamCatalog({ guruId: user?.role === 'guru' ? user.id : undefined }),
      ]);
      setItems(soalList);
      setExams(examList);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const openAdd = () => {
    setEditing(null);
    setExamId(exams[0]?.id ?? null);
    setMapel(exams[0]?.mapel ?? user?.mapel ?? 'Matematika');
    setKelas(exams[0]?.kelas ?? 'X-A');
    setQuestionText('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setCorrect('A');
    setFormErr('');
    setModalOpen(true);
  };

  const openEdit = (q: BankSoalItem) => {
    setEditing(q);
    setExamId(q.exam_id);
    setMapel(q.mapel);
    setKelas(q.kelas);
    setQuestionText(q.question_text);
    setOptA(q.option_a);
    setOptB(q.option_b);
    setOptC(q.option_c);
    setOptD(q.option_d);
    setCorrect(q.correct_option);
    setFormErr('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    const err = validateQuestionInput({
      questionText,
      optionA: optA,
      optionB: optB,
      optionC: optC,
      optionD: optD,
      correctOption: correct,
    });
    if (err) {
      setFormErr(err);
      return;
    }

    setSaving(true);
    try {
      await examEngineService.saveBankSoal({
        id: editing?.id,
        exam_id: examId,
        mapel: mapel || 'Umum',
        kelas: kelas || 'X-A',
        guru_id: user?.id ?? 'guru',
        question_text: questionText,
        option_a: optA,
        option_b: optB,
        option_c: optC,
        option_d: optD,
        correct_option: correct,
      });
      setModalOpen(false);
      await loadData();
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Gagal menyimpan soal.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (q: BankSoalItem) => {
    konfirmasiHapus('Hapus Soal', 'Yakin ingin menghapus soal ini dari bank soal?', async () => {
      const removed = await examEngineService.deleteBankSoal(q.id);
      setLastDeleted(removed);
      await loadData();
    });
  };

  const handleUndo = async () => {
    if (!lastDeleted) return;
    await examEngineService.restoreBankSoal(lastDeleted);
    setLastDeleted(null);
    await loadData();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() =>
              router.replace(
                (user?.role === 'admin' ? '/dashboard-admin' : '/dashboard-guru') as Href,
              )
            }
            hitSlop={10}
          >
            <Text style={styles.back}>‹ Kembali</Text>
          </Pressable>
          <Pressable onPress={openAdd} style={styles.addBtn}>
            <Text style={styles.addText}>+ Tambah Soal</Text>
          </Pressable>
        </View>

        <Text style={styles.title}>Bank Soal Privat</Text>
        <Text style={styles.subtitle}>
          Kunci jawaban disimpan terpisah & tidak pernah diunduh ke perangkat siswa
        </Text>

        {lastDeleted ? (
          <View style={styles.undoBar}>
            <Text style={styles.undoText}>1 soal dihapus.</Text>
            <Pressable onPress={handleUndo}>
              <Text style={styles.undoBtn}>Batalkan (Undo)</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 32 }} />
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="library-outline" size={38} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada soal di Bank Soal</Text>
            <Text style={styles.emptyDesc}>
              Tambahkan soal pilihan ganda A–D beserta kunci jawabannya. Soal yang ditambahkan otomatis dipakai saat siswa mengunduh paket ujian.
            </Text>
          </View>
        ) : (
          items.map((q, idx) => (
            <View key={q.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.tag}>
                  <Text style={styles.tagText}>
                    #{idx + 1} • {q.mapel} ({q.kelas})
                  </Text>
                </View>
                <View style={styles.keyTag}>
                  <Text style={styles.keyTagText}>Kunci: {q.correct_option}</Text>
                </View>
              </View>
              <Text style={styles.qText}>{q.question_text}</Text>
              <Text style={styles.optPreview}>
                A. {q.option_a} | B. {q.option_b} | C. {q.option_c} | D. {q.option_d}
              </Text>
              <View style={styles.cardActions}>
                <Pressable onPress={() => openEdit(q)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Ubah</Text>
                </Pressable>
                <Pressable onPress={() => handleDelete(q)} style={styles.smallBtnDel}>
                  <Text style={styles.smallBtnDelText}>Hapus</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.topRow}>
                <Text style={styles.modalTitle}>{editing ? 'Ubah Soal' : 'Tambah Soal Baru'}</Text>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </Pressable>
              </View>

              {exams.length > 0 ? (
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.fieldLabel}>Tautkan ke Ujian</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                    {exams.map((ex) => {
                      const active = examId === ex.id;
                      return (
                        <Pressable
                          key={ex.id}
                          onPress={() => {
                            setExamId(ex.id);
                            setMapel(ex.mapel);
                            setKelas(ex.kelas);
                          }}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>
                            {ex.judul}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              <InputField label="Mata Pelajaran" value={mapel} onChangeText={setMapel} placeholder="Matematika" />
              <InputField label="Kelas" value={kelas} onChangeText={setKelas} placeholder="X-A" />
              <InputField
                label="Pertanyaan"
                value={questionText}
                onChangeText={setQuestionText}
                placeholder="Tulis teks soal di sini..."
              />
              <InputField label="Opsi A" value={optA} onChangeText={setOptA} placeholder="Pilihan A" />
              <InputField label="Opsi B" value={optB} onChangeText={setOptB} placeholder="Pilihan B" />
              <InputField label="Opsi C" value={optC} onChangeText={setOptC} placeholder="Pilihan C" />
              <InputField label="Opsi D" value={optD} onChangeText={setOptD} placeholder="Pilihan D" />

              <Text style={styles.fieldLabel}>Kunci Jawaban</Text>
              <View style={styles.keyRow}>
                {OPTIONS.map((o) => (
                  <Pressable
                    key={o}
                    onPress={() => setCorrect(o)}
                    style={[styles.keyChoice, correct === o && styles.keyChoiceActive]}
                  >
                    <Text style={[styles.keyChoiceText, correct === o && { color: '#FFFFFF' }]}>
                      {o}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {formErr ? <Text style={styles.errText}>{formErr}</Text> : null}

              <View style={{ marginTop: 18 }}>
                <GradientButton
                  text={saving ? 'Menyimpan...' : 'Simpan Soal'}
                  onPress={handleSave}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 22, paddingBottom: 48 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  back: { fontSize: 15, fontWeight: '600', color: COLORS.primary },
  addBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  addText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  title: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 16 },
  undoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  undoText: { color: '#FFFFFF', fontSize: 13 },
  undoBtn: { color: '#60A5FA', fontSize: 13, fontWeight: '700' },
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
    shadowRadius: 10,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  tag: { backgroundColor: '#EAF2FF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tagText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  keyTag: { backgroundColor: '#E8FBEF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  keyTagText: { fontSize: 11, fontWeight: '700', color: '#16A34A' },
  qText: { fontSize: 14, fontWeight: '700', color: COLORS.text, lineHeight: 20 },
  optPreview: { fontSize: 12, color: COLORS.muted, marginTop: 6 },
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  smallBtn: { backgroundColor: '#EAF2FF', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
  smallBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  smallBtnDel: { backgroundColor: '#FEE2E2', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
  smallBtnDelText: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    maxHeight: '88%',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 8, marginBottom: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
  },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  keyRow: { flexDirection: 'row', gap: 10 },
  keyChoice: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyChoiceActive: { backgroundColor: '#16A34A' },
  keyChoiceText: { fontSize: 15, fontWeight: '800', color: '#334155' },
  errText: { fontSize: 12, color: '#DC2626', marginTop: 10, fontWeight: '600' },
});
