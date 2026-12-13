import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getSchoolOperatorSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { buildCsvDocument, exportCsvFile } from '@/utils/csvTransfer';

type SchoolAttemptRow = Awaited<ReturnType<typeof academicService.listSchoolExamAttempts>>[number];

export default function SchoolOperatorExamsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<Array<Record<string, unknown>>>([]);
  const [results, setResults] = useState<Array<Record<string, unknown>>>([]);
  const [attempts, setAttempts] = useState<SchoolAttemptRow[]>([]);
  const [students, setStudents] = useState<
    Array<{ membershipId: string; name: string; nisn: string }>
  >([]);

  // Search attempts
  const [attemptQuery, setAttemptQuery] = useState('');

  // Manual force-reset modal (works even if student hasn't synced local SQLite yet)
  const [showForceResetModal, setShowForceResetModal] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [resetReason, setResetReason] = useState('');

  // Confirmation modal state for resetting answers
  const [pendingReset, setPendingReset] = useState<{
    examId: string;
    examTitle: string;
    studentMembershipId: string;
    studentName: string;
    attemptId?: string | null;
    reason?: string;
  } | null>(null);
  const [resetting, setResetting] = useState(false);

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [ex, res, att, members] = await Promise.all([
        academicService.listStaffExams(schoolId),
        academicService.listExamResults(schoolId),
        academicService.listSchoolExamAttempts(schoolId),
        academicService.listSchoolMembers(schoolId),
      ]);
      setExams(ex);
      setResults(res);
      setAttempts(att);

      const stuList = members
        .filter((m) => String(m.role) === 'student' && String(m.status) === 'active')
        .map((m) => {
          const prof = m.profiles as { full_name?: string } | null;
          return {
            membershipId: String(m.id),
            name: prof?.full_name ?? 'Siswa',
            nisn: String(m.login_identifier ?? '-'),
          };
        });
      setStudents(stuList);
      if (!selectedExamId && ex[0]) setSelectedExamId(String(ex[0].id));
      if (!selectedStudentId && stuList[0]) setSelectedStudentId(stuList[0].membershipId);
    } finally {
      setLoading(false);
    }
  }, [schoolId, selectedExamId, selectedStudentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredAttempts = useMemo(() => {
    const q = attemptQuery.trim().toLowerCase();
    if (!q) return attempts;
    return attempts.filter(
      (a) =>
        a.student_name.toLowerCase().includes(q) ||
        a.login_identifier.toLowerCase().includes(q) ||
        a.exam_title.toLowerCase().includes(q) ||
        a.subject_name.toLowerCase().includes(q),
    );
  }, [attempts, attemptQuery]);

  async function handleExportResultsCsv() {
    const csv = buildCsvDocument(
      ['Ujian', 'Siswa', 'NISN', 'Score', 'TotalPoints', 'Correct', 'Wrong', 'Unanswered', 'Status'],
      results.map((r) => {
        const att = r.exam_attempts as Record<string, unknown> | null;
        const examTitle = String((att?.exams as { title?: string } | null)?.title ?? '-');
        const mem = att?.school_memberships as {
          login_identifier?: string;
          profiles?: { full_name?: string };
        } | null;
        return [
          examTitle,
          mem?.profiles?.full_name ?? '-',
          mem?.login_identifier ?? '-',
          r.score,
          r.total_points,
          r.correct_count,
          r.wrong_count,
          r.unanswered_count,
          r.review_status,
        ];
      }),
    );
    await exportCsvFile(`rekap-nilai-${school?.code ?? 'school'}.csv`, csv);
    showToast({
      tone: 'success',
      message: `Export ${results.length} baris rekap nilai sekolah CSV berhasil.`,
    });
  }

  async function handleConfirmResetAnswers() {
    if (!pendingReset) return;
    setResetting(true);
    try {
      const outcome = await academicService.resetStudentExamAnswers({
        schoolId,
        examId: pendingReset.examId,
        studentMembershipId: pendingReset.studentMembershipId,
        attemptId: pendingReset.attemptId ?? null,
        reason: pendingReset.reason || resetReason || 'Reset jawaban oleh Operator Sekolah',
      });
      setPendingReset(null);
      setShowForceResetModal(false);
      setResetReason('');
      showToast({
        tone: 'success',
        message: `Reset selesai untuk ${pendingReset.studentName}: ${outcome.deleted_attempts} attempt, ${outcome.deleted_answers} jawaban, & ${outcome.deleted_results} nilai dihapus dari database + sinyal reset lokal dikirim.`,
      });
      await loadData();
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal mereset jawaban peserta.',
      });
    } finally {
      setResetting(false);
    }
  }

  function handleRequestForceReset() {
    const targetExam = exams.find((e) => String(e.id) === selectedExamId);
    const targetStu = students.find((s) => s.membershipId === selectedStudentId);
    if (!targetExam || !targetStu) {
      showToast({ tone: 'warning', message: 'Pilih ujian dan siswa terlebih dahulu.' });
      return;
    }
    setPendingReset({
      examId: selectedExamId,
      examTitle: String(targetExam.title),
      studentMembershipId: targetStu.membershipId,
      studentName: `${targetStu.name} (${targetStu.nisn})`,
      attemptId: null,
      reason: resetReason,
    });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Sekolah"
      roleTone="info"
      roleIcon="business"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Ujian, Reset Jawaban & Nilai"
      pageSubtitle="Monitoring ujian, hapus/reset jawaban peserta (DB & SQLite lokal), dan export CSV"
      activeKey="exams"
      sections={getSchoolOperatorSidebarSections({ exams: exams.length })}
      onRefresh={loadData}
    >
      <View style={styles.actionRow}>
        <View style={styles.flex1}>
          <GradientButton
            text="Reset Paksa Peserta"
            icon="refresh-outline"
            variant="danger"
            onPress={() => setShowForceResetModal(true)}
          />
        </View>
        {results.length > 0 && (
          <View style={styles.flex1}>
            <GradientButton
              text={`Export CSV (${results.length})`}
              icon="download-outline"
              variant="outline"
              onPress={handleExportResultsCsv}
            />
          </View>
        )}
      </View>

      {loading ? (
        <StateView mode="loading" title="Loading school exams & attempts..." />
      ) : (
        <>
          {/* SECTION 1: Attempt List & Direct Answer Reset from Database */}
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <ThemedText type="subtitle">
                  Attempt & Jawaban Tersimpan ({filteredAttempts.length}/{attempts.length})
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted" style={styles.mt2}>
                  Menghapus jawaban, nilai, receipt, & attempt di database server sekaligus mereset SQLite lokal siswa.
                </ThemedText>
              </View>
              <StatusBadge label="Operator Only" tone="warning" icon="trash-outline" />
            </View>

            {attempts.length > 0 && (
              <View
                style={[
                  styles.searchBar,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <Ionicons name="search-outline" size={17} color={theme.textSoft} />
                <TextInput
                  value={attemptQuery}
                  onChangeText={setAttemptQuery}
                  placeholder="Cari nama siswa, NISN, atau judul ujian..."
                  placeholderTextColor={theme.textSoft}
                  style={[styles.searchInput, { color: theme.text }]}
                  accessibilityLabel="Cari attempt peserta"
                />
                {attemptQuery.length > 0 && (
                  <Pressable onPress={() => setAttemptQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={theme.textSoft} />
                  </Pressable>
                )}
              </View>
            )}

            {filteredAttempts.length === 0 ? (
              <ThemedText type="caption" themeColor="textMuted" style={styles.mt8}>
                {attempts.length === 0
                  ? 'Belum ada jawaban/attempt yang tersimpan di database server.'
                  : 'Tidak ada attempt yang cocok dengan pencarian.'}
              </ThemedText>
            ) : (
              filteredAttempts.map((a) => (
                <View
                  key={a.attempt_id}
                  style={[styles.row, { borderTopColor: theme.surfaceBorder }]}
                >
                  <View style={styles.flex1}>
                    <ThemedText type="smallBold">
                      {a.student_name} ({a.login_identifier})
                    </ThemedText>
                    <ThemedText type="caption" themeColor="primary">
                      {a.exam_title} • {a.subject_name}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textMuted" style={styles.mt2}>
                      Jawaban: {a.answer_count} • Skor:{' '}
                      {a.score !== null ? `${a.score}/${a.total_points ?? '-'}` : 'Belum dinilai'} •
                      Status: {a.status}
                    </ThemedText>
                  </View>
                  <Pressable
                    onPress={() =>
                      setPendingReset({
                        examId: a.exam_id,
                        examTitle: a.exam_title,
                        studentMembershipId: a.student_membership_id,
                        studentName: `${a.student_name} (${a.login_identifier})`,
                        attemptId: a.attempt_id,
                      })
                    }
                    style={[styles.resetBtn, { backgroundColor: theme.dangerTint }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Reset jawaban ${a.student_name} untuk ${a.exam_title}`}
                  >
                    <Ionicons name="refresh-outline" size={14} color={theme.danger} />
                    <ThemedText type="caption" themeColor="danger" style={styles.resetBtnText}>
                      Reset Jawaban
                    </ThemedText>
                  </Pressable>
                </View>
              ))
            )}
          </Card>

          {/* SECTION 2: Exam List */}
          <Card style={styles.card}>
            <ThemedText type="subtitle" style={styles.mb8}>
              Ujian Sekolah ({exams.length})
            </ThemedText>
            {exams.map((e) => (
              <View key={String(e.id)} style={[styles.row, { borderTopColor: theme.surfaceBorder }]}>
                <View style={styles.flex1}>
                  <ThemedText type="smallBold">{String(e.title)}</ThemedText>
                  <ThemedText type="caption" themeColor="textMuted">
                    {String(e.duration_minutes)}m • Token Soal:{' '}
                    {e.access_token_hint ? String(e.access_token_hint) : 'None'}
                  </ThemedText>
                </View>
                <StatusBadge
                  label={String(e.status).toUpperCase()}
                  tone={e.status === 'published' ? 'success' : 'neutral'}
                />
              </View>
            ))}
          </Card>
        </>
      )}

      {/* Clean Dedicated Form: Force Reset by Exam + Student */}
      <FormSheetModal
        visible={showForceResetModal}
        title="Reset Ujian Peserta"
        subtitle="Hapus data server + kirim sinyal reset SQLite lokal perangkat siswa"
        onClose={() => setShowForceResetModal(false)}
      >
        <Card style={styles.card}>
          <SearchableDropdown
            label="Pilih Ujian"
            placeholder="Pilih ujian..."
            searchPlaceholder="Cari judul ujian..."
            options={exams.map((ex) => ({
              value: String(ex.id),
              label: String(ex.title),
              subtitle: `Durasi ${String(ex.duration_minutes)}m • ${String(ex.status).toUpperCase()}`,
            }))}
            value={selectedExamId || null}
            onSelect={setSelectedExamId}
            emptyText="Ujian tidak ditemukan."
          />

          <SearchableDropdown
            label="Pilih Siswa"
            placeholder="Pilih siswa..."
            searchPlaceholder="Cari nama atau NISN siswa..."
            options={students.map((stu) => ({
              value: stu.membershipId,
              label: stu.name,
              subtitle: `NISN: ${stu.nisn}`,
              badge: stu.nisn,
            }))}
            value={selectedStudentId || null}
            onSelect={setSelectedStudentId}
            emptyText="Siswa tidak ditemukan."
          />

          <InputField
            label="Alasan Reset (Dicatat di Audit Log)"
            placeholder="Contoh: Gangguan perangkat / izin ujian susulan"
            value={resetReason}
            onChangeText={setResetReason}
          />

          <GradientButton
            text="Reset Jawaban & Izinkan Ulang Ujian"
            icon="trash-outline"
            variant="danger"
            disabled={!selectedExamId || !selectedStudentId}
            onPress={handleRequestForceReset}
          />
        </Card>
      </FormSheetModal>

      <ConfirmDialog
        visible={Boolean(pendingReset)}
        title="Hapus & Reset Jawaban Peserta?"
        message={`Seluruh jawaban, skor, receipt, dan attempt milik ${pendingReset?.studentName ?? ''} pada ujian "${pendingReset?.examTitle ?? ''}" akan dihapus permanen dari database server dan diset ulang di perangkat siswa agar bisa mengerjakan ulang.`}
        confirmLabel="Ya, Reset Jawaban"
        danger
        loading={resetting}
        onConfirm={handleConfirmResetAnswers}
        onCancel={() => setPendingReset(null)}
      />
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  mt2: { marginTop: 2 },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mt12: { marginTop: 12 },
  mb8: { marginBottom: 8 },
  mb14: { marginBottom: 14 },
  card: { marginBottom: 14, padding: 16 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 8,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 13 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
  },
  resetBtnText: { fontWeight: '700' },
  flex1: { flex: 1 },
});
