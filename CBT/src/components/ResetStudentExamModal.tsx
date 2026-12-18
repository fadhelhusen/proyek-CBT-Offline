import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useAuth } from '@/context/auth-context';
import { VALID_KELAS } from '@/constants/kelas';
import { parseGuruMapelList } from '@/constants/mapel';
import { examEngineService } from '@/services/examEngineService';
import { konfirmasiHapus, tampilkanGalat } from '@/lib/dialog';
import { formatFriendlyError } from '@/utils/friendlyError';
import { COLORS } from '@/components/DashboardParts';
import type { ExamCatalogItem, ExamResultSummary } from '@/types/cbt-exam';

interface StudentRow {
  id: string;
  username: string;
  nama: string;
  kelas: string;
}

interface ResetStudentExamModalProps {
  visible: boolean;
  initialExamId?: string | null;
  onClose: () => void;
  onResetDone?: () => void;
}

export function ResetStudentExamModal({
  visible,
  initialExamId,
  onClose,
  onResetDone,
}: ResetStudentExamModalProps) {
  const { user } = useAuth();
  const isGuru = user?.role === 'guru';
  const guruMapelList = useMemo(() => parseGuruMapelList(user?.mapel), [user?.mapel]);
  const guruMapel = guruMapelList.join(', ');

  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [results, setResults] = useState<ExamResultSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(initialExamId ?? '');
  const [search, setSearch] = useState('');
  const [kelasFilter, setKelasFilter] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [justResetIds, setJustResetIds] = useState<Record<string, boolean>>({});
  const [banner, setBanner] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setBanner('');
    setJustResetIds({});
    setSearch('');
    setKelasFilter('ALL');
    try {
      const mapelScope = isGuru ? guruMapel || '__NO_MAPEL__' : undefined;
      const [examList, studentList, resultList] = await Promise.all([
        examEngineService.listExamCatalog({
          guruId: isGuru ? user.id : undefined,
          mapel: mapelScope,
        }),
        examEngineService.listStudentsForUnlockKeys(),
        examEngineService.listExamResults({ mapel: isGuru ? guruMapel : undefined }),
      ]);
      setExams(examList);
      setStudents(studentList);
      setResults(resultList);

      const preferred =
        initialExamId && examList.some((e) => e.id === initialExamId)
          ? initialExamId
          : examList[0]?.id ?? '';
      setSelectedExamId(preferred);
    } catch (e) {
      tampilkanGalat('Gagal memuat data reset', formatFriendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [user, isGuru, guruMapel, initialExamId]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) loadData();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [visible, loadData]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? null,
    [exams, selectedExamId],
  );

  const resultByStudentId = useMemo(() => {
    const map: Record<string, ExamResultSummary> = {};
    for (const r of results) {
      if (r.exam_id === selectedExamId && r.student_id) {
        map[r.student_id] = r;
      }
    }
    return map;
  }, [results, selectedExamId]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (kelasFilter !== 'ALL' && s.kelas.trim() !== kelasFilter) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [students, search, kelasFilter]);

  const handleReset = (student: StudentRow) => {
    if (!selectedExam) {
      tampilkanGalat('Pilih ujian dulu', 'Pilih jadwal ujian yang ingin direset untuk siswa ini.');
      return;
    }

    const doneRes = resultByStudentId[student.id];
    const detailText = doneRes
      ? `Siswa "${student.nama}" sudah menyelesaikan "${selectedExam.judul}" (Nilai: ${doneRes.score}). Nilai & jawaban sebelumnya akan dihapus agar siswa bisa mengerjakan ulang dari awal.`
      : `Reset sesi ujian "${selectedExam.judul}" untuk "${student.nama}"? Jika siswa sedang mengerjakan atau terkunci, ujiannya akan dikembalikan ke awal agar bisa dikerjakan ulang.`;

    konfirmasiHapus('Reset Ujian Siswa', detailText, async () => {
      setResettingId(student.id);
      setBanner('');
      try {
        await examEngineService.resetStudentExamAttempt({
          examId: selectedExam.id,
          studentId: student.id,
          studentName: student.nama,
        });
        setJustResetIds((prev) => ({ ...prev, [`${selectedExam.id}:${student.id}`]: true }));
        setResults((prev) =>
          prev.filter((r) => !(r.exam_id === selectedExam.id && r.student_id === student.id)),
        );
        setBanner(
          `Ujian "${selectedExam.judul}" untuk ${student.nama} berhasil direset! Siswa bisa langsung membuka ulang ujian untuk mengerjakan lagi.`,
        );
        onResetDone?.();
      } catch (e) {
        tampilkanGalat('Gagal mereset ujian', formatFriendlyError(e));
      } finally {
        setResettingId(null);
      }
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Reset Ujian Siswa</Text>
              <Text style={styles.sub}>
                Berlaku untuk siswa yang sedang mengerjakan maupun yang sudah selesai mengerjakan soal
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color="#64748B" />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={{ marginVertical: 32 }} />
          ) : exams.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="document-text-outline" size={32} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {isGuru
                  ? 'Belum ada ujian untuk mata pelajaranmu.'
                  : 'Belum ada jadwal ujian terdaftar.'}
              </Text>
            </View>
          ) : (
            <>
              {/* Pilih Ujian */}
              <Text style={styles.label}>Pilih Ujian</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
                style={{ flexGrow: 0, marginBottom: 10 }}
              >
                {exams.map((ex) => {
                  const active = ex.id === selectedExamId;
                  return (
                    <Pressable
                      key={ex.id}
                      onPress={() => setSelectedExamId(ex.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, active && styles.chipTextActive]}
                        numberOfLines={1}
                      >
                        {ex.judul} • Kls {ex.kelas}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Cari Siswa & Filter Kelas */}
              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={16} color={COLORS.muted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Cari nama atau NISN siswa..."
                  placeholderTextColor="#94A3B8"
                  style={styles.searchInput}
                />
                {!!search && (
                  <Pressable onPress={() => setSearch('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </Pressable>
                )}
              </View>

              <View style={styles.kelasRow}>
                {(['ALL', ...VALID_KELAS] as const).map((k) => {
                  const active = kelasFilter === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setKelasFilter(k)}
                      style={[styles.kChip, active && styles.kChipActive]}
                    >
                      <Text style={[styles.kChipText, active && styles.kChipTextActive]}>
                        {k === 'ALL' ? 'Semua' : `Kelas ${k}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {banner ? (
                <View style={styles.okBox}>
                  <Ionicons name="checkmark-circle" size={16} color={COLORS.green} />
                  <Text style={styles.okText}>{banner}</Text>
                </View>
              ) : null}

              {/* Daftar Siswa */}
              <ScrollView
                style={styles.listScroll}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {filteredStudents.length === 0 ? (
                  <Text style={styles.emptyText}>Tidak ada siswa yang cocok dengan pencarian.</Text>
                ) : (
                  filteredStudents.map((s) => {
                    const doneRes = resultByStudentId[s.id];
                    const wasReset = justResetIds[`${selectedExamId}:${s.id}`];
                    const busy = resettingId === s.id;

                    return (
                      <View key={s.id} style={styles.studentRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.studentName} numberOfLines={1}>
                            {s.nama}
                          </Text>
                          <View style={styles.metaRow}>
                            <Text style={styles.studentMeta}>
                              {s.username} • Kls {s.kelas || '-'}
                            </Text>
                            {wasReset ? (
                              <View style={[styles.statusTag, { backgroundColor: '#DCFCE7' }]}>
                                <Text style={[styles.statusTagText, { color: '#15803D' }]}>
                                  Direset
                                </Text>
                              </View>
                            ) : doneRes ? (
                              <View style={[styles.statusTag, { backgroundColor: '#DBEAFE' }]}>
                                <Text style={[styles.statusTagText, { color: '#1D4ED8' }]}>
                                  Selesai ({doneRes.score})
                                </Text>
                              </View>
                            ) : (
                              <View style={[styles.statusTag, { backgroundColor: '#FEF3C7' }]}>
                                <Text style={[styles.statusTagText, { color: '#B45309' }]}>
                                  Aktif / Siap
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>

                        <Pressable
                          onPress={() => handleReset(s)}
                          disabled={busy}
                          style={[styles.resetBtn, busy && { opacity: 0.55 }]}
                        >
                          <Ionicons name="refresh-outline" size={14} color={COLORS.red} />
                          <Text style={styles.resetBtnText}>
                            {busy ? '...' : 'Reset'}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 12, color: COLORS.muted, marginTop: 3, lineHeight: 17 },
  label: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 6 },
  chipsRow: { gap: 7 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: 210,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 11,
    height: 40,
    marginBottom: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  kelasRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  kChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  kChipActive: { backgroundColor: '#EFF6FF' },
  kChipText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  kChipTextActive: { color: COLORS.primary, fontWeight: '700' },
  okBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 10,
  },
  okText: { flex: 1, fontSize: 11, fontWeight: '700', color: '#15803D', lineHeight: 16 },
  listScroll: { maxHeight: 360 },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  studentName: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' },
  studentMeta: { fontSize: 11, color: COLORS.muted },
  statusTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  statusTagText: { fontSize: 10, fontWeight: '800' },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  resetBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.red },
  emptyBox: { paddingVertical: 26, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 12, color: COLORS.muted, textAlign: 'center', paddingVertical: 14 },
});
