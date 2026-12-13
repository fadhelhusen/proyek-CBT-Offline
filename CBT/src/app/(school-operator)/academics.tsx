import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getSchoolOperatorSidebarSections } from '@/constants/roleNavigation';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { buildCsvDocument, exportCsvFile } from '@/utils/csvTransfer';

export default function SchoolOperatorAcademicsScreen() {
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [classes, setClasses] = useState<
    Array<{ id: string; code: string; name: string; academic_year: string }>
  >([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [activeForm, setActiveForm] = useState<'NONE' | 'CLASS' | 'SUBJECT'>('NONE');

  const [classCode, setClassCode] = useState('');
  const [className, setClassName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [subjCode, setSubjCode] = useState('');
  const [subjName, setSubjName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    const [cls, sub] = await Promise.all([
      academicService.listClasses(schoolId),
      academicService.listSubjects(schoolId),
    ]);
    setClasses(cls);
    setSubjects(sub);
  }, [schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddClass() {
    if (!classCode.trim() || !className.trim()) {
      setFormError('Kode dan nama kelas wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await academicService.createClass({
        schoolId,
        code: classCode,
        name: className,
        academicYear,
      });
      setClassCode('');
      setClassName('');
      setActiveForm('NONE');
      showToast({ tone: 'success', message: 'Kelas baru berhasil ditambahkan.' });
      await loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menambah kelas.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSubject() {
    if (!subjCode.trim() || !subjName.trim()) {
      setFormError('Kode dan nama mata pelajaran wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await academicService.createSubject({ schoolId, code: subjCode, name: subjName });
      setSubjCode('');
      setSubjName('');
      setActiveForm('NONE');
      showToast({ tone: 'success', message: 'Mata pelajaran baru berhasil ditambahkan.' });
      await loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menambah mata pelajaran.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  }

  async function handleExportAcademicsCsv() {
    const csv = buildCsvDocument(
      ['type', 'code', 'name', 'extra'],
      [
        ...classes.map((c) => ['CLASS', c.code, c.name, c.academic_year]),
        ...subjects.map((s) => ['SUBJECT', s.code, s.name, 'active']),
      ],
    );
    await exportCsvFile(`akademik-${school?.code ?? 'school'}.csv`, csv);
    showToast({ tone: 'success', message: 'Export struktur kelas & mapel CSV berhasil.' });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Sekolah"
      roleTone="info"
      roleIcon="business"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Kelas & Mata Pelajaran"
      pageSubtitle="Daftar rombel & mapel • Input baru dibuka melalui form terpisah"
      activeKey="academics"
      sections={getSchoolOperatorSidebarSections({ classes: classes.length })}
      onRefresh={loadData}
    >
      <View style={styles.actionRow}>
        <View style={styles.flex1}>
          <GradientButton
            text="+ Tambah Kelas"
            icon="add-circle-outline"
            onPress={() => {
              setFormError('');
              setActiveForm('CLASS');
            }}
          />
        </View>
        <View style={styles.flex1}>
          <GradientButton
            text="+ Tambah Mapel"
            icon="book-outline"
            variant="outline"
            onPress={() => {
              setFormError('');
              setActiveForm('SUBJECT');
            }}
          />
        </View>
      </View>

      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <ThemedText type="subtitle">Kelas / Rombel ({classes.length})</ThemedText>
          <Pressable onPress={handleExportAcademicsCsv}>
            <ThemedText type="linkPrimary">Export CSV</ThemedText>
          </Pressable>
        </View>
        <View style={styles.chipWrap}>
          {classes.map((c) => (
            <StatusBadge key={c.id} label={`${c.name} (${c.academic_year})`} tone="info" />
          ))}
        </View>
      </Card>

      <Card style={styles.card}>
        <ThemedText type="subtitle">Mata Pelajaran ({subjects.length})</ThemedText>
        <View style={styles.chipWrap}>
          {subjects.map((s) => (
            <StatusBadge key={s.id} label={`${s.code} • ${s.name}`} tone="success" />
          ))}
        </View>
      </Card>

      <FormSheetModal
        visible={activeForm === 'CLASS'}
        title="Tambah Kelas / Rombel"
        subtitle="Tambahkan rombel baru ke sekolah"
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <InputField
            label="Kode Kelas"
            placeholder="XII-IPA-2"
            autoCapitalize="characters"
            value={classCode}
            onChangeText={setClassCode}
          />
          <InputField
            label="Nama Kelas"
            placeholder="XII IPA 2"
            value={className}
            onChangeText={setClassName}
          />
          <InputField
            label="Tahun Ajaran"
            value={academicYear}
            onChangeText={setAcademicYear}
            error={formError}
          />
          <GradientButton
            text="Simpan Kelas"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleAddClass}
          />
        </Card>
      </FormSheetModal>

      <FormSheetModal
        visible={activeForm === 'SUBJECT'}
        title="Tambah Mata Pelajaran"
        subtitle="Tambahkan mata pelajaran baru ke sekolah"
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <InputField
            label="Kode Mapel"
            placeholder="FIS"
            autoCapitalize="characters"
            value={subjCode}
            onChangeText={setSubjCode}
          />
          <InputField
            label="Nama Mapel"
            placeholder="Fisika"
            value={subjName}
            onChangeText={setSubjName}
            error={formError}
          />
          <GradientButton
            text="Simpan Mata Pelajaran"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleAddSubject}
          />
        </Card>
      </FormSheetModal>
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  flex1: { flex: 1 },
  card: { marginBottom: 14, padding: 16 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
});
