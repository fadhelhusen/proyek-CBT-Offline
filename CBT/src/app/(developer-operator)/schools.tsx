import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getDeveloperSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useToast } from '@/stores/ToastContext';

export default function DeveloperSchoolsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const [schools, setSchools] = useState<
    Awaited<ReturnType<typeof academicService.getPlatformOverview>>['schools']
  >([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pendingToggle, setPendingToggle] = useState<{
    id: string;
    name: string;
    code: string;
    currentStatus: string;
  } | null>(null);
  const [toggling, setToggling] = useState(false);

  const filteredSchools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
    );
  }, [schools, query]);

  const load = useCallback(async () => {
    const overview = await academicService.getPlatformOverview();
    setSchools(overview.schools);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate() {
    setSaving(true);
    setFormError('');
    try {
      await academicService.createOrUpdateTenant({
        action: 'create',
        name,
        code,
        status: 'active',
      });
      setName('');
      setCode('');
      setShowCreateModal(false);
      showToast({ tone: 'success', message: 'Tenant sekolah baru berhasil didaftarkan.' });
      await load();
    } catch (e) {
      const errText = e instanceof Error ? e.message : 'Gagal membuat tenant.';
      setFormError(errText);
      showToast({ tone: 'error', message: errText });
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmToggle() {
    if (!pendingToggle) return;
    const next = pendingToggle.currentStatus === 'active' ? 'suspended' : 'active';
    setToggling(true);
    try {
      await academicService.createOrUpdateTenant({
        action: 'update',
        schoolId: pendingToggle.id,
        status: next,
      });
      showToast({
        tone: next === 'active' ? 'success' : 'warning',
        message: `Tenant ${pendingToggle.code} diubah ke ${next.toUpperCase()}.`,
      });
      setPendingToggle(null);
      await load();
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal mengubah status tenant.',
      });
    } finally {
      setToggling(false);
    }
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Developer"
      roleTone="info"
      roleIcon="terminal"
      organizationTitle="EduCBT Platform"
      organizationSub="Manajemen Multi-Tenant"
      pageTitle="Kelola Tenant Sekolah"
      pageSubtitle="Daftar tenant sekolah • Registrasi tenant baru melalui form terpisah"
      activeKey="schools"
      sections={getDeveloperSidebarSections({ schools: schools.length })}
      onRefresh={load}
    >
      <View style={styles.mb14}>
        <GradientButton
          text="+ Daftarkan Tenant Sekolah Baru"
          icon="add-circle-outline"
          onPress={() => {
            setFormError('');
            setShowCreateModal(true);
          }}
        />
      </View>

      <ThemedText type="subtitle" style={styles.mb10}>
        Daftar Tenant ({filteredSchools.length}/{schools.length})
      </ThemedText>

      <View
        style={[
          styles.searchBar,
          { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={theme.textSoft} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Cari nama sekolah atau kode tenant..."
          placeholderTextColor={theme.textSoft}
          style={[styles.searchInput, { color: theme.text }]}
          accessibilityLabel="Cari tenant sekolah"
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={16} color={theme.textSoft} />
          </Pressable>
        )}
      </View>

      <View style={styles.list}>
        {filteredSchools.map((s) => (
          <Card key={s.id} style={styles.schoolCard}>
            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <ThemedText type="subtitle">{s.name}</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  Kode: {s.code} • {s.member_count} pengguna • {s.active_exam_count} ujian aktif •{' '}
                  {s.attempt_count} attempt
                </ThemedText>
              </View>
              <StatusBadge
                label={s.status.toUpperCase()}
                tone={s.status === 'active' ? 'success' : 'danger'}
              />
            </View>
            <Pressable
              onPress={() =>
                setPendingToggle({
                  id: s.id,
                  name: s.name,
                  code: s.code,
                  currentStatus: s.status,
                })
              }
              style={styles.mt10}
              accessibilityRole="button"
              accessibilityLabel={`${s.status === 'active' ? 'Tangguhkan' : 'Aktifkan'} tenant ${s.code}`}
            >
              <ThemedText
                type="caption"
                themeColor={s.status === 'active' ? 'danger' : 'success'}
                style={{ fontWeight: '700' }}
              >
                {s.status === 'active' ? 'Tangguhkan Tenant' : 'Aktifkan Tenant'}
              </ThemedText>
            </Pressable>
          </Card>
        ))}
      </View>

      <FormSheetModal
        visible={showCreateModal}
        title="Registrasi Tenant Sekolah Baru"
        subtitle="Tambahkan tenant sekolah baru ke platform EduCBT"
        onClose={() => setShowCreateModal(false)}
      >
        <Card style={styles.card}>
          <InputField
            label="Nama Sekolah"
            placeholder="Contoh: SMAN 3 Cendekia"
            value={name}
            onChangeText={setName}
          />
          <InputField
            label="Kode Tenant Unik (4–32 karakter)"
            placeholder="Contoh: SMAN03"
            autoCapitalize="characters"
            value={code}
            onChangeText={setCode}
            error={formError}
          />
          <GradientButton
            text="Simpan Tenant Sekolah"
            icon="checkmark-circle-outline"
            loading={saving}
            onPress={handleCreate}
          />
        </Card>
      </FormSheetModal>

      <ConfirmDialog
        visible={Boolean(pendingToggle)}
        title={
          pendingToggle?.currentStatus === 'active'
            ? `Tangguhkan Tenant ${pendingToggle.code}?`
            : `Aktifkan Tenant ${pendingToggle?.code ?? ''}?`
        }
        message={
          pendingToggle?.currentStatus === 'active'
            ? `Seluruh akun pada ${pendingToggle.name} tidak akan bisa mengakses layanan sampai tenant diaktifkan kembali.`
            : `Akses seluruh pengguna ${pendingToggle?.name ?? ''} akan dipulihkan.`
        }
        confirmLabel={
          pendingToggle?.currentStatus === 'active' ? 'Ya, Tangguhkan' : 'Ya, Aktifkan'
        }
        danger={pendingToggle?.currentStatus === 'active'}
        loading={toggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setPendingToggle(null)}
      />
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  mb10: { marginBottom: 10 },
  mb14: { marginBottom: 14 },
  mt10: { marginTop: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14 },
  card: { marginBottom: 14, padding: 16 },
  list: { gap: 10 },
  schoolCard: { padding: 14 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  flex1: { flex: 1 },
});
