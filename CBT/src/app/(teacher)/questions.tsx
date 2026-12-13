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
import { getTeacherSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { validateQuestionInput } from '@/domain/validators';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import {
  buildCsvDocument,
  exportCsvFile,
  parseQuestionsCsv,
  type CsvQuestionImportPreview,
} from '@/utils/csvTransfer';
import type { AnswerOption } from '@/types/educbt';

const OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D'];

export default function TeacherQuestionsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';
  const membershipId = session?.activeMembership?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [banks, setBanks] = useState<Array<{ id: string; title: string; subject_id: string }>>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [questions, setQuestions] = useState<
    Array<{
      id: string;
      question_text: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      default_points: number;
    }>
  >([]);

  // Clean separate form modal state
  const [activeForm, setActiveForm] = useState<'NONE' | 'BANK' | 'QUESTION' | 'CSV'>('NONE');

  // Create Bank form
  const [bankTitle, setBankTitle] = useState('');
  const [bankSubjectId, setBankSubjectId] = useState('');

  // Add Question form
  const [qText, setQText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOpt, setCorrectOpt] = useState<AnswerOption>('A');

  // Import CSV form
  const [csvText, setCsvText] = useState(
    'question_text,option_a,option_b,option_c,option_d,correct_option,points\n"Hasil dari 2^5 adalah...",16,32,64,128,B,20',
  );
  const [csvPreview, setCsvPreview] = useState<CsvQuestionImportPreview | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);

  const [saving, setSaving] = useState(false);
  const [questionQuery, setQuestionQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<{ id: string; preview: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');

  const filteredQuestions = useMemo(() => {
    const q = questionQuery.trim().toLowerCase();
    if (!q) return questions;
    return questions.filter(
      (item) =>
        item.question_text.toLowerCase().includes(q) ||
        item.option_a.toLowerCase().includes(q) ||
        item.option_b.toLowerCase().includes(q) ||
        item.option_c.toLowerCase().includes(q) ||
        item.option_d.toLowerCase().includes(q),
    );
  }, [questions, questionQuery]);

  const activeBankObj = banks.find((b) => b.id === selectedBankId);

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [subjRows, bankRows] = await Promise.all([
        academicService.listSubjects(schoolId),
        academicService.listQuestionBanks(schoolId),
      ]);
      setSubjects(subjRows);
      setBanks(bankRows);
      if (subjRows[0] && !bankSubjectId) setBankSubjectId(subjRows[0].id);
      const activeBank = selectedBankId || bankRows[0]?.id || '';
      setSelectedBankId(activeBank);
      if (activeBank) {
        const qs = await academicService.listQuestionsByBank(schoolId, activeBank);
        setQuestions(qs);
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId, bankSubjectId, selectedBankId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function selectBank(bankId: string) {
    setSelectedBankId(bankId);
    const qs = await academicService.listQuestionsByBank(schoolId, bankId);
    setQuestions(qs);
  }

  async function handleCreateBank() {
    if (!bankTitle.trim() || !bankSubjectId) {
      setFormError('Judul bank soal dan mapel wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const created = await academicService.createQuestionBank({
        schoolId,
        subjectId: bankSubjectId,
        membershipId,
        title: bankTitle,
      });
      setBankTitle('');
      setSelectedBankId(created.id);
      setActiveForm('NONE');
      showToast({ tone: 'success', message: `Bank soal "${created.title}" tersimpan.` });
      await loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal membuat bank soal.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddQuestion() {
    if (!selectedBankId) {
      setFormError('Pilih bank soal terlebih dahulu.');
      return;
    }
    const err = validateQuestionInput({
      questionText: qText,
      optionA: optA,
      optionB: optB,
      optionC: optC,
      optionD: optD,
      correctOption: correctOpt,
    });
    if (err) {
      setFormError(err);
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await academicService.createQuestionWithPrivateKey({
        schoolId,
        bankId: selectedBankId,
        questionText: qText,
        optionA: optA,
        optionB: optB,
        optionC: optC,
        optionD: optD,
        correctOption: correctOpt,
      });
      setQText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setActiveForm('NONE');
      showToast({ tone: 'success', message: 'Soal baru & kunci privat tersimpan.' });
      await selectBank(selectedBankId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menyimpan soal.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handleImportQuestionsCsv() {
    if (!selectedBankId || !csvPreview || csvPreview.validRows.length === 0) return;
    setImportingCsv(true);
    let ok = 0;
    let fail = 0;
    for (const row of csvPreview.validRows) {
      try {
        await academicService.createQuestionWithPrivateKey({
          schoolId,
          bankId: selectedBankId,
          questionText: row.questionText,
          optionA: row.optionA,
          optionB: row.optionB,
          optionC: row.optionC,
          optionD: row.optionD,
          correctOption: row.correctOption,
          points: row.points,
        });
        ok++;
      } catch {
        fail++;
      }
    }
    setImportingCsv(false);
    setActiveForm('NONE');
    showToast({
      tone: fail === 0 ? 'success' : 'warning',
      message: `Import CSV Soal selesai: ${ok} berhasil, ${fail} gagal.`,
    });
    await selectBank(selectedBankId);
  }

  async function handleExportQuestionsCsv() {
    const csv = buildCsvDocument(
      ['no', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'points'],
      questions.map((q, idx) => [
        idx + 1,
        q.question_text,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.default_points,
      ]),
    );
    await exportCsvFile(`bank-soal-${selectedBankId.slice(0, 8)}.csv`, csv);
    showToast({ tone: 'success', message: `Export ${questions.length} soal ke CSV berhasil.` });
  }

  async function handleConfirmDeleteQuestion() {
    if (!pendingDelete) return;
    const deletedId = pendingDelete.id;
    const activeBank = selectedBankId;
    setDeleting(true);
    try {
      await academicService.deleteQuestion(schoolId, deletedId);
      setPendingDelete(null);
      await selectBank(activeBank);
      showToast({
        tone: 'warning',
        message: 'Soal dinonaktifkan dari bank soal.',
        actionLabel: 'Undo',
        onAction: async () => {
          await academicService.restoreQuestion(schoolId, deletedId);
          await selectBank(activeBank);
          showToast({ tone: 'success', message: 'Soal berhasil dipulihkan.' });
        },
      });
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal menghapus soal.',
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Bank Soal & CSV"
      pageSubtitle="Pilih bank soal lalu kelola butir soal melalui form terpisah"
      activeKey="questions"
      sections={getTeacherSidebarSections({ banks: banks.length })}
      onRefresh={loadData}
    >
      {loading ? (
        <StateView mode="loading" title="Loading question banks..." />
      ) : (
        <>
          {/* Clean Action Bar */}
          <View style={styles.actionRow}>
            <View style={styles.flex1}>
              <GradientButton
                text="+ Tambah Soal"
                icon="add-circle-outline"
                disabled={!selectedBankId}
                onPress={() => {
                  setFormError('');
                  setActiveForm('QUESTION');
                }}
              />
            </View>
            <View style={styles.flex1}>
              <GradientButton
                text="+ Bank Baru"
                icon="folder-open-outline"
                variant="outline"
                onPress={() => {
                  setFormError('');
                  setActiveForm('BANK');
                }}
              />
            </View>
          </View>

          <View style={styles.subActionRow}>
            <Pressable
              onPress={() => {
                setFormError('');
                setCsvPreview(null);
                setActiveForm('CSV');
              }}
              disabled={!selectedBankId}
              style={[styles.pillBtn, { backgroundColor: theme.primarySoft }]}
            >
              <Ionicons name="cloud-upload-outline" size={15} color={theme.primary} />
              <ThemedText type="caption" themeColor="primary" style={styles.pillBtnText}>
                Import CSV
              </ThemedText>
            </Pressable>
            {questions.length > 0 && (
              <Pressable
                onPress={handleExportQuestionsCsv}
                style={[styles.pillBtn, { backgroundColor: theme.backgroundElement }]}
              >
                <Ionicons name="download-outline" size={15} color={theme.textSecondary} />
                <ThemedText type="caption" themeColor="textSecondary" style={styles.pillBtnText}>
                  Export CSV ({questions.length})
                </ThemedText>
              </Pressable>
            )}
          </View>

          {/* Bank Selector Dropdown with Search */}
          <Card style={styles.card}>
            <SearchableDropdown
              label="Pilih Bank Soal Aktif"
              placeholder="Pilih bank soal..."
              searchPlaceholder="Cari judul bank soal..."
              options={banks.map((b) => ({
                value: b.id,
                label: b.title,
              }))}
              value={selectedBankId || null}
              onSelect={(val) => selectBank(val)}
              emptyText="Bank soal tidak ditemukan."
            />
          </Card>

          {/* Clean Question List */}
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">
                Daftar Soal ({filteredQuestions.length}/{questions.length})
              </ThemedText>
              {activeBankObj && <StatusBadge label={activeBankObj.title} tone="info" />}
            </View>

            {questions.length > 0 && (
              <View
                style={[
                  styles.searchBar,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <Ionicons name="search-outline" size={17} color={theme.textSoft} />
                <TextInput
                  value={questionQuery}
                  onChangeText={setQuestionQuery}
                  placeholder="Cari pertanyaan atau opsi A–D..."
                  placeholderTextColor={theme.textSoft}
                  style={[styles.searchInput, { color: theme.text }]}
                  accessibilityLabel="Cari soal di bank aktif"
                />
                {questionQuery.length > 0 && (
                  <Pressable onPress={() => setQuestionQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={theme.textSoft} />
                  </Pressable>
                )}
              </View>
            )}

            {filteredQuestions.length === 0 ? (
              <ThemedText type="caption" themeColor="textMuted" style={styles.mt10}>
                {questions.length === 0
                  ? 'Belum ada soal di bank ini. Klik "+ Tambah Soal" atau "Import CSV".'
                  : 'Tidak ada soal yang cocok dengan pencarian.'}
              </ThemedText>
            ) : (
              filteredQuestions.map((q, idx) => (
                <View key={q.id} style={[styles.qRow, { borderTopColor: theme.surfaceBorder }]}>
                  <View style={styles.flex1}>
                    <ThemedText type="smallBold">
                      #{idx + 1} ({q.default_points} pt) — {q.question_text}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
                      A: {q.option_a} • B: {q.option_b} • C: {q.option_c} • D: {q.option_d}
                    </ThemedText>
                  </View>
                  <Pressable
                    onPress={() =>
                      setPendingDelete({ id: q.id, preview: q.question_text.slice(0, 90) })
                    }
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Hapus soal nomor ${idx + 1}`}
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </Pressable>
                </View>
              ))
            )}
          </Card>
        </>
      )}

      {/* Dedicated Form View 1: Create Question Bank */}
      <FormSheetModal
        visible={activeForm === 'BANK'}
        title="Buat Bank Soal Baru"
        subtitle="Pilih mata pelajaran dan nama bank soal"
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <SearchableDropdown
            label="Mata Pelajaran"
            placeholder="Pilih mata pelajaran..."
            searchPlaceholder="Cari kode atau nama mapel..."
            options={subjects.map((s) => ({
              value: s.id,
              label: s.name,
              subtitle: `Kode: ${s.code}`,
              badge: s.code,
            }))}
            value={bankSubjectId || null}
            onSelect={setBankSubjectId}
            emptyText="Mata pelajaran tidak ditemukan."
          />
          <InputField
            label="Judul Bank Soal"
            placeholder="Contoh: Bank Soal UAS Informatika"
            value={bankTitle}
            onChangeText={setBankTitle}
            error={formError}
          />
          <GradientButton
            text="Simpan Bank Soal"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleCreateBank}
          />
        </Card>
      </FormSheetModal>

      {/* Dedicated Form View 2: Add Single Question */}
      <FormSheetModal
        visible={activeForm === 'QUESTION'}
        title="Tambah Soal Baru (A–D)"
        subtitle={activeBankObj ? `Bank: ${activeBankObj.title}` : 'Kunci jawaban privat server-side'}
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <InputField
            label="Teks Pertanyaan"
            multiline
            numberOfLines={3}
            value={qText}
            onChangeText={setQText}
            style={styles.multiInput}
          />
          <InputField label="Opsi A" value={optA} onChangeText={setOptA} />
          <InputField label="Opsi B" value={optB} onChangeText={setOptB} />
          <InputField label="Opsi C" value={optC} onChangeText={setOptC} />
          <InputField label="Opsi D" value={optD} onChangeText={setOptD} />

          <ThemedText type="smallBold" style={styles.mb8}>
            Kunci Jawaban Privat (Server-Side)
          </ThemedText>
          <View style={styles.optRow}>
            {OPTIONS.map((opt) => (
              <Pressable
                key={opt}
                onPress={() => setCorrectOpt(opt)}
                style={[
                  styles.optBtn,
                  { backgroundColor: correctOpt === opt ? theme.primary : theme.backgroundElement },
                ]}
              >
                <ThemedText
                  type="smallBold"
                  style={{ color: correctOpt === opt ? theme.textOnPrimary : theme.text }}
                >
                  {opt}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          {!!formError && (
            <ThemedText type="small" themeColor="danger" style={styles.mt10}>
              {formError}
            </ThemedText>
          )}

          <GradientButton
            text="Simpan Soal & Kunci"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleAddQuestion}
            style={styles.mt12}
          />
        </Card>
      </FormSheetModal>

      {/* Dedicated Form View 3: Import Questions CSV */}
      <FormSheetModal
        visible={activeForm === 'CSV'}
        title="Import Soal Massal (CSV)"
        subtitle={activeBankObj ? `Target: ${activeBankObj.title}` : undefined}
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <ThemedText type="caption" themeColor="textMuted" style={styles.mb8}>
            Format: question_text,option_a,option_b,option_c,option_d,correct_option,points
          </ThemedText>
          <InputField
            label="Payload CSV Soal"
            multiline
            numberOfLines={6}
            value={csvText}
            onChangeText={setCsvText}
            style={styles.csvInput}
          />
          <View style={styles.optRow}>
            <View style={styles.flex1}>
              <GradientButton
                text="Validate CSV"
                variant="outline"
                onPress={() => setCsvPreview(parseQuestionsCsv(csvText))}
              />
            </View>
            {csvPreview && csvPreview.validRows.length > 0 && (
              <View style={styles.flex1}>
                <GradientButton
                  text={`Import (${csvPreview.validRows.length})`}
                  loading={importingCsv}
                  onPress={handleImportQuestionsCsv}
                />
              </View>
            )}
          </View>
          {csvPreview && (
            <View style={styles.mt12}>
              <StatusBadge
                label={`Valid: ${csvPreview.validRows.length} • Error: ${csvPreview.errors.length}`}
                tone={csvPreview.errors.length > 0 ? 'warning' : 'success'}
              />
              {csvPreview.errors.map((e) => (
                <ThemedText key={e.lineNumber} type="caption" themeColor="danger" style={styles.mt4}>
                  Line {e.lineNumber}: {e.reason}
                </ThemedText>
              ))}
            </View>
          )}
        </Card>
      </FormSheetModal>

      <ConfirmDialog
        visible={Boolean(pendingDelete)}
        title="Hapus Soal dari Bank?"
        message={`Soal "${pendingDelete?.preview ?? ''}" akan dinonaktifkan dari bank soal. Anda masih dapat mengembalikannya via tombol Undo.`}
        confirmLabel="Ya, Hapus"
        danger
        loading={deleting}
        onConfirm={handleConfirmDeleteQuestion}
        onCancel={() => setPendingDelete(null)}
      />
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  subActionRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  pillBtnText: { fontWeight: '700' },
  mt4: { marginTop: 4 },
  mt10: { marginTop: 10 },
  mt12: { marginTop: 12 },
  mb8: { marginBottom: 8 },
  card: { marginBottom: 14, padding: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill },
  multiInput: { minHeight: 72, textAlignVertical: 'top' },
  csvInput: { minHeight: 110, textAlignVertical: 'top' },
  optRow: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  optBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 13 },
  qRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
});
