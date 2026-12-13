import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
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
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { copyOrShareText } from '@/utils/clipboard';

export default function TeacherExamsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';
  const membershipId = session?.activeMembership?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<Array<Record<string, unknown>>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [banks, setBanks] = useState<Array<{ id: string; title: string }>>([]);

  // Clean form modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [tokenModalExam, setTokenModalExam] = useState<{
    id: string;
    title: string;
    subjCode: string;
  } | null>(null);
  const [rotateTokenInput, setRotateTokenInput] = useState('');

  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('60');
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [instructions, setInstructions] = useState('Offline mode wajib aktif sebelum memulai ujian.');
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [bankId, setBankId] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [latestTokenCard, setLatestTokenCard] = useState<{ title: string; token: string } | null>(
    null,
  );
  const [formError, setFormError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [examRows, subjRows, clsRows, bankRows] = await Promise.all([
        academicService.listStaffExams(schoolId),
        academicService.listSubjects(schoolId),
        academicService.listClasses(schoolId),
        academicService.listQuestionBanks(schoolId),
      ]);
      setExams(examRows);
      setSubjects(subjRows);
      setClasses(clsRows);
      setBanks(bankRows);
      if (!subjectId && subjRows[0]) setSubjectId(subjRows[0].id);
      if (!classId && clsRows[0]) setClassId(clsRows[0].id);
      if (!bankId && bankRows[0]) setBankId(bankRows[0].id);
    } finally {
      setLoading(false);
    }
  }, [schoolId, subjectId, classId, bankId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateExam() {
    if (!title.trim() || !subjectId || !classId || !bankId) {
      setFormError('Judul, mapel, kelas, dan bank soal wajib dipilih.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const now = new Date();
      const ends = new Date(now.getTime() + 14 * 24 * 3600 * 1000);
      const created = await academicService.createExamWithQuestionsAndClass({
        schoolId,
        subjectId,
        membershipId,
        classId,
        bankId,
        title,
        instructions,
        durationMinutes: Math.max(5, Number(duration) || 60),
        startsAt: now.toISOString(),
        endsAt: ends.toISOString(),
      });

      const subjCode = subjects.find((s) => s.id === subjectId)?.code ?? 'EXM';
      const defaultTok =
        accessTokenInput.trim().toUpperCase() ||
        `${subjCode}-${Math.floor(1000 + Math.random() * 9000)}`;

      await academicService.setExamAccessToken({
        schoolId,
        examId: created.id,
        plaintextToken: defaultTok,
      });

      const createdTitle = title.trim();
      setTitle('');
      setAccessTokenInput('');
      setShowCreateModal(false);
      setLatestTokenCard({ title: createdTitle, token: defaultTok });
      showToast({ tone: 'success', message: `Draft "${createdTitle}" & Token Soal dibuat.` });
      await loadAll();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal membuat ujian.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateAccessToken() {
    if (!tokenModalExam) return;
    const custom = rotateTokenInput.trim();
    const nextToken =
      custom || `${tokenModalExam.subjCode}-${Math.floor(1000 + Math.random() * 9000)}`;
    setSaving(true);
    setFormError('');
    try {
      const res = await academicService.setExamAccessToken({
        schoolId,
        examId: tokenModalExam.id,
        plaintextToken: nextToken,
      });
      setLatestTokenCard({ title: tokenModalExam.title, token: res.plaintextToken });
      setTokenModalExam(null);
      setRotateTokenInput('');
      showToast({ tone: 'success', message: `Token Soal "${tokenModalExam.title}" diperbarui.` });
      await loadAll();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal update token soal.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(examId: string) {
    setPublishingId(examId);
    try {
      const res = await academicService.publishExamPackage(schoolId, examId);
      showToast({
        tone: 'success',
        message: `Published v${res.version} (${res.questionCount} soal, SHA-256 verified).`,
      });
      await loadAll();
    } catch (e) {
      showToast({ tone: 'error', message: e instanceof Error ? e.message : 'Publish gagal.' });
    } finally {
      setPublishingId(null);
    }
  }

  async function handleCopyToken(token: string) {
    const mode = await copyOrShareText(token, 'Token Soal EduCBT');
    showToast({
      tone: 'success',
      message: mode === 'copied' ? `Token Soal ${token} disalin.` : `Token Soal ${token} dibagikan.`,
    });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Ujian & Token Soal"
      pageSubtitle="Jadwal ujian, Token Soal unik per mapel, dan publikasi paket SHA-256"
      activeKey="exams"
      sections={getTeacherSidebarSections({ exams: exams.length, banks: banks.length })}
      onRefresh={loadAll}
    >
      <View style={styles.mb14}>
        <GradientButton
          text="+ Buat Ujian Baru"
          icon="add-circle-outline"
          onPress={() => {
            setFormError('');
            setShowCreateModal(true);
          }}
        />
      </View>

      {latestTokenCard && (
        <View
          style={[
            styles.tokenHighlight,
            { backgroundColor: theme.successTint, borderColor: theme.success },
          ]}
        >
          <View style={styles.flex1}>
            <ThemedText type="caption" themeColor="success" style={{ fontWeight: '700' }}>
              TOKEN SOAL TERBARU — {latestTokenCard.title}
            </ThemedText>
            <ThemedText type="title" themeColor="success" style={styles.mt4}>
              {latestTokenCard.token}
            </ThemedText>
          </View>
          <Pressable
            onPress={() => handleCopyToken(latestTokenCard.token)}
            style={[styles.copyBtn, { backgroundColor: theme.surface }]}
            accessibilityRole="button"
            accessibilityLabel={`Salin token soal ${latestTokenCard.token}`}
          >
            <Ionicons name="copy-outline" size={16} color={theme.success} />
            <ThemedText type="caption" themeColor="success" style={{ fontWeight: '700' }}>
              Copy
            </ThemedText>
          </Pressable>
        </View>
      )}

      {loading ? (
        <StateView mode="loading" title="Loading exams..." />
      ) : exams.length === 0 ? (
        <StateView
          mode="empty"
          title="Belum ada ujian"
          description="Klik tombol '+ Buat Ujian Baru' untuk menjadwalkan ujian dan menerbitkan paket soal."
        />
      ) : (
        <>
          <ThemedText type="subtitle" style={styles.mb10}>
            Daftar Ujian ({exams.length})
          </ThemedText>
          {exams.map((ex) => {
            const exId = String(ex.id);
            const status = String(ex.status);
            const subj = ex.subjects as { code?: string; name?: string } | null;
            const pkgs = (ex.exam_packages as Array<Record<string, unknown>> | null) ?? [];
            const currentPkg = pkgs.find((p) => p.is_current === true);
            return (
              <Card key={exId} style={styles.card}>
                <View style={styles.rowBetween}>
                  <ThemedText type="caption" themeColor="primary">
                    {subj?.code ?? '-'} • {subj?.name ?? '-'}
                  </ThemedText>
                  <StatusBadge
                    label={status.toUpperCase()}
                    tone={status === 'published' ? 'success' : 'neutral'}
                  />
                </View>
                <ThemedText type="subtitle" style={styles.mt4}>
                  {String(ex.title)}
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
                  Durasi: {String(ex.duration_minutes)}m • Paket:{' '}
                  {currentPkg ? `v${String(currentPkg.version)}` : 'Belum terbit'} • Token Soal:{' '}
                  {ex.access_token_hint ? String(ex.access_token_hint) : 'Belum diatur'}
                </ThemedText>

                <View style={[styles.twoCol, styles.mt12]}>
                  <View style={styles.flex1}>
                    <GradientButton
                      text="Atur Token"
                      icon="key-outline"
                      variant="outline"
                      onPress={() => {
                        setFormError('');
                        setRotateTokenInput('');
                        setTokenModalExam({
                          id: exId,
                          title: String(ex.title),
                          subjCode: subj?.code ?? 'EXM',
                        });
                      }}
                    />
                  </View>
                  <View style={styles.flex1}>
                    <GradientButton
                      text={currentPkg ? 'Republish' : 'Publish Paket'}
                      icon="cloud-upload-outline"
                      loading={publishingId === exId}
                      onPress={() => handlePublish(exId)}
                    />
                  </View>
                </View>
              </Card>
            );
          })}
        </>
      )}

      {/* Clean Dedicated Form: Create Draft Exam */}
      <FormSheetModal
        visible={showCreateModal}
        title="Buat Ujian Baru"
        subtitle="Atur jadwal, kelas target, bank soal, dan Token Soal"
        onClose={() => setShowCreateModal(false)}
      >
        <Card style={styles.card}>
          <InputField
            label="Judul Ujian"
            placeholder="Contoh: UAS Informatika XII"
            value={title}
            onChangeText={setTitle}
          />
          <View style={styles.twoCol}>
            <View style={styles.flex1}>
              <InputField
                label="Durasi (menit)"
                keyboardType="numeric"
                value={duration}
                onChangeText={setDuration}
              />
            </View>
            <View style={styles.flex1}>
              <InputField
                label="Token Soal (opsional)"
                placeholder="Auto: MAPEL-XXXX"
                autoCapitalize="characters"
                value={accessTokenInput}
                onChangeText={setAccessTokenInput}
              />
            </View>
          </View>
          <InputField label="Instruksi" value={instructions} onChangeText={setInstructions} />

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
            value={subjectId || null}
            onSelect={setSubjectId}
            emptyText="Mata pelajaran tidak ditemukan."
          />

          <SearchableDropdown
            label="Kelas Target"
            placeholder="Pilih kelas target..."
            searchPlaceholder="Cari nama kelas..."
            options={classes.map((c) => ({
              value: c.id,
              label: c.name,
            }))}
            value={classId || null}
            onSelect={setClassId}
            emptyText="Kelas tidak ditemukan."
          />

          <SearchableDropdown
            label="Sumber Bank Soal"
            placeholder="Pilih bank soal..."
            searchPlaceholder="Cari judul bank soal..."
            options={banks.map((b) => ({
              value: b.id,
              label: b.title,
            }))}
            value={bankId || null}
            onSelect={setBankId}
            emptyText="Bank soal tidak ditemukan."
          />

          {!!formError && (
            <ThemedText type="small" themeColor="danger" style={styles.mt8}>
              {formError}
            </ThemedText>
          )}

          <GradientButton
            text="Simpan Draft Ujian"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleCreateExam}
            style={styles.mt12}
          />
        </Card>
      </FormSheetModal>

      {/* Clean Dedicated Form: Rotate Access Token */}
      <FormSheetModal
        visible={Boolean(tokenModalExam)}
        title="Atur / Rotasi Token Soal"
        subtitle={tokenModalExam?.title}
        onClose={() => setTokenModalExam(null)}
      >
        <Card style={styles.card}>
          <InputField
            label="Token Soal Baru"
            placeholder={`Kosongkan untuk auto (${tokenModalExam?.subjCode ?? 'EXM'}-XXXX)`}
            autoCapitalize="characters"
            value={rotateTokenInput}
            onChangeText={setRotateTokenInput}
            error={formError}
          />
          <GradientButton
            text="Simpan Token Soal"
            icon="key-outline"
            loading={saving}
            onPress={handleRotateAccessToken}
          />
        </Card>
      </FormSheetModal>
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mt12: { marginTop: 12 },
  mb10: { marginBottom: 10 },
  mb14: { marginBottom: 14 },
  tokenHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: 14,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  card: { marginBottom: 14, padding: 16 },
  twoCol: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
