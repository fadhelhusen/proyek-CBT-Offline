import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getSchoolOperatorSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { parseUsersCsv, type CsvImportPreview } from '@/domain/validators';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { buildCsvDocument, exportCsvFile } from '@/utils/csvTransfer';
import type { SchoolRole } from '@/types/educbt';

export default function SchoolOperatorUsersScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session, startLoginAs } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<Array<Record<string, unknown>>>([]);
  const [activeForm, setActiveForm] = useState<'NONE' | 'USER' | 'CSV'>('NONE');

  // Create user form
  const [role, setRole] = useState<'student' | 'teacher'>('student');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // CSV form
  const [csvText, setCsvText] = useState(
    'full_name,role,login_identifier,nisn,temporary_password\nDewi Lestari,student,0059990001,0059990001,Siswa1234',
  );
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [importing, setImporting] = useState(false);

  // List filter & confirm
  const [memberQuery, setMemberQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'student' | 'teacher'>('ALL');
  const [pendingToggle, setPendingToggle] = useState<{
    id: string;
    name: string;
    currentStatus: string;
  } | null>(null);
  const [toggling, setToggling] = useState(false);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return members.filter((m) => {
      const mRole = String(m.role);
      if (roleFilter !== 'ALL' && mRole !== roleFilter) return false;
      if (!q) return true;
      const prof = m.profiles as { full_name?: string } | null;
      const name = (prof?.full_name ?? '').toLowerCase();
      const loginId = String(m.login_identifier ?? '').toLowerCase();
      return name.includes(q) || loginId.includes(q);
    });
  }, [members, memberQuery, roleFilter]);

  const loadMembers = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const rows = await academicService.listSchoolMembers(schoolId);
      setMembers(rows);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function handleCreateUser() {
    setFormError('');
    setSubmitting(true);
    try {
      const cleanId = identifier.trim().toUpperCase();
      await academicService.provisionSchoolUser({
        schoolId,
        role,
        fullName,
        loginIdentifier: cleanId,
        nisn: role === 'student' ? cleanId : null,
        temporaryPassword: tempPassword,
      });
      setFullName('');
      setIdentifier('');
      setTempPassword('');
      setActiveForm('NONE');
      showToast({ tone: 'success', message: `User ${cleanId} (${role}) provisioned.` });
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Provisioning gagal.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRunCsvImport() {
    if (!csvPreview || csvPreview.validRows.length === 0) return;
    setImporting(true);
    let okCount = 0;
    let errCount = 0;

    for (const row of csvPreview.validRows) {
      try {
        await academicService.provisionSchoolUser({
          schoolId,
          role: row.role,
          fullName: row.fullName,
          loginIdentifier: row.loginIdentifier,
          nisn: row.nisn,
          temporaryPassword: row.temporaryPassword,
        });
        okCount++;
      } catch {
        errCount++;
      }
    }

    setImporting(false);
    setActiveForm('NONE');
    showToast({
      tone: errCount === 0 ? 'success' : 'warning',
      message: `Import CSV: ${okCount} OK, ${errCount} error.`,
    });
    await loadMembers();
  }

  async function handleExportMembersCsv() {
    const csv = buildCsvDocument(
      ['full_name', 'role', 'login_identifier', 'status', 'face_enrollment'],
      members.map((m) => {
        const prof = m.profiles as { full_name?: string } | null;
        const sp = m.student_profiles as { face_enrollment_status?: string } | null;
        return [
          prof?.full_name ?? '-',
          m.role,
          m.login_identifier ?? '-',
          m.status,
          sp?.face_enrollment_status ?? '-',
        ];
      }),
    );
    await exportCsvFile(`users-${school?.code ?? 'school'}.csv`, csv);
    showToast({ tone: 'success', message: `Export ${members.length} akun CSV berhasil.` });
  }

  async function handleConfirmToggleStatus() {
    if (!pendingToggle) return;
    const nextStatus = pendingToggle.currentStatus === 'active' ? 'suspended' : 'active';
    setToggling(true);
    try {
      await academicService.updateMemberStatus(schoolId, pendingToggle.id, nextStatus);
      showToast({
        tone: nextStatus === 'active' ? 'success' : 'warning',
        message: `Akun ${pendingToggle.name} diubah ke ${nextStatus.toUpperCase()}.`,
      });
      setPendingToggle(null);
      await loadMembers();
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal update status.',
      });
    } finally {
      setToggling(false);
    }
  }

  async function handleLoginAs(m: Record<string, unknown>) {
    if (!school) return;
    const mRole = String(m.role) as SchoolRole;
    if (mRole !== 'student' && mRole !== 'teacher') return;
    const prof = m.profiles as { full_name?: string; email_display?: string | null } | null;
    const sp = m.student_profiles as {
      nisn: string;
      face_enrollment_status: 'not_enrolled' | 'enrolled' | 'revoked' | 'needs_review';
    } | null;

    try {
      const next = await startLoginAs({
        membership_id: String(m.id),
        user_id: String(m.user_id),
        school_id: schoolId,
        role: mRole,
        login_identifier: (m.login_identifier as string | null) ?? null,
        full_name: prof?.full_name ?? 'User',
        email_display: prof?.email_display ?? null,
        school,
        student_profile: sp,
      });
      router.replace(getDashboardRouteForRole(next.activeRole));
      showToast({
        tone: 'info',
        message: `Login As aktif sebagai ${prof?.full_name ?? 'User'} (${mRole}).`,
      });
    } catch (e) {
      showToast({ tone: 'error', message: e instanceof Error ? e.message : 'Login As gagal.' });
    }
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Sekolah"
      roleTone="info"
      roleIcon="business"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Akun, CSV & Login As"
      pageSubtitle="Daftar akun sekolah • Input user & import CSV tersedia di tampilan form terpisah"
      activeKey="users"
      sections={getSchoolOperatorSidebarSections({ members: members.length })}
      onRefresh={loadMembers}
    >
      {/* Clean Action Bar */}
      <View style={styles.actionRow}>
        <View style={styles.flex1}>
          <GradientButton
            text="+ Tambah Akun"
            icon="person-add-outline"
            onPress={() => {
              setFormError('');
              setActiveForm('USER');
            }}
          />
        </View>
        <View style={styles.flex1}>
          <GradientButton
            text="Import CSV"
            icon="cloud-upload-outline"
            variant="outline"
            onPress={() => {
              setCsvPreview(null);
              setActiveForm('CSV');
            }}
          />
        </View>
      </View>

      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <ThemedText type="subtitle">
            Anggota Sekolah ({filteredMembers.length}/{members.length})
          </ThemedText>
          {members.length > 0 && (
            <Pressable onPress={handleExportMembersCsv}>
              <ThemedText type="linkPrimary">Export CSV</ThemedText>
            </Pressable>
          )}
        </View>

        <View
          style={[
            styles.searchBar,
            { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
          ]}
        >
          <Ionicons name="search-outline" size={17} color={theme.textSoft} />
          <TextInput
            value={memberQuery}
            onChangeText={setMemberQuery}
            placeholder="Cari nama atau NISN / username..."
            placeholderTextColor={theme.textSoft}
            style={[styles.searchInput, { color: theme.text }]}
            accessibilityLabel="Cari anggota sekolah"
          />
          {memberQuery.length > 0 && (
            <Pressable onPress={() => setMemberQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={theme.textSoft} />
            </Pressable>
          )}
        </View>

        <View style={styles.filterRow}>
          {[
            { id: 'ALL', label: 'Semua' },
            { id: 'student', label: 'Siswa' },
            { id: 'teacher', label: 'Guru' },
          ].map((f) => {
            const active = roleFilter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setRoleFilter(f.id as typeof roleFilter)}
                style={[
                  styles.filterChip,
                  { backgroundColor: active ? theme.primary : theme.backgroundElement },
                ]}
              >
                <ThemedText
                  type="caption"
                  style={{
                    color: active ? theme.textOnPrimary : theme.textSecondary,
                    fontWeight: '600',
                  }}
                >
                  {f.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <StateView mode="loading" title="Loading members..." />
        ) : filteredMembers.length === 0 ? (
          <ThemedText type="caption" themeColor="textMuted" style={styles.mt10}>
            Tidak ada anggota yang cocok dengan filter pencarian.
          </ThemedText>
        ) : (
          filteredMembers.map((m) => {
            const id = String(m.id);
            const prof = m.profiles as { full_name?: string } | null;
            const memberName = prof?.full_name ?? '-';
            const status = String(m.status);
            const mRole = String(m.role);
            const canLoginAs = status === 'active' && (mRole === 'student' || mRole === 'teacher');
            return (
              <View key={id} style={[styles.memberRow, { borderTopColor: theme.surfaceBorder }]}>
                <View style={styles.flex1}>
                  <ThemedText type="smallBold">{memberName}</ThemedText>
                  <ThemedText type="caption" themeColor="textMuted">
                    {String(m.login_identifier ?? '-')} • {mRole.toUpperCase()} • {status}
                  </ThemedText>
                </View>
                <View style={styles.rowActions}>
                  {canLoginAs && (
                    <Pressable
                      onPress={() => handleLoginAs(m)}
                      style={[styles.miniBtn, { backgroundColor: theme.primarySoft }]}
                    >
                      <ThemedText type="caption" themeColor="primary" style={{ fontWeight: '700' }}>
                        Login As
                      </ThemedText>
                    </Pressable>
                  )}
                  {mRole !== 'school_operator' && (
                    <Pressable
                      onPress={() =>
                        setPendingToggle({ id, name: memberName, currentStatus: status })
                      }
                      style={[
                        styles.miniBtn,
                        { backgroundColor: status === 'active' ? theme.dangerTint : theme.successTint },
                      ]}
                    >
                      <ThemedText
                        type="caption"
                        themeColor={status === 'active' ? 'danger' : 'success'}
                        style={{ fontWeight: '700' }}
                      >
                        {status === 'active' ? 'Suspend' : 'Activate'}
                      </ThemedText>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })
        )}
      </Card>

      {/* Clean Dedicated Form 1: Provision User */}
      <FormSheetModal
        visible={activeForm === 'USER'}
        title="Provision User Baru"
        subtitle="Buat akun Siswa atau Guru / Pengawas baru"
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <View style={styles.roleRow}>
            {(['student', 'teacher'] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRole(r)}
                style={[
                  styles.roleBtn,
                  { backgroundColor: role === r ? theme.primary : theme.backgroundElement },
                ]}
              >
                <ThemedText
                  type="smallBold"
                  style={{ color: role === r ? theme.textOnPrimary : theme.text }}
                >
                  {r === 'student' ? 'Siswa' : 'Guru / Pengawas'}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          <InputField label="Nama Lengkap" value={fullName} onChangeText={setFullName} />
          <InputField
            label={role === 'student' ? 'NISN (8–20 digit)' : 'Username Guru'}
            value={identifier}
            onChangeText={setIdentifier}
          />
          <InputField
            label="Password Sementara (min 8 char)"
            isPassword
            value={tempPassword}
            onChangeText={setTempPassword}
            error={formError}
          />

          <GradientButton
            text="Simpan Akun Baru"
            icon="person-add-outline"
            loading={submitting}
            onPress={handleCreateUser}
          />
        </Card>
      </FormSheetModal>

      {/* Clean Dedicated Form 2: Import CSV Users */}
      <FormSheetModal
        visible={activeForm === 'CSV'}
        title="Import Users Massal (CSV)"
        subtitle="Format: full_name,role,login_identifier,nisn,temporary_password"
        onClose={() => setActiveForm('NONE')}
      >
        <Card style={styles.card}>
          <InputField
            label="CSV Input"
            multiline
            numberOfLines={6}
            value={csvText}
            onChangeText={setCsvText}
            style={styles.csvInput}
          />
          <View style={styles.roleRow}>
            <View style={styles.flex1}>
              <GradientButton
                text="Validate CSV"
                variant="outline"
                onPress={() => setCsvPreview(parseUsersCsv(csvText))}
              />
            </View>
            {csvPreview && csvPreview.validRows.length > 0 && (
              <View style={styles.flex1}>
                <GradientButton
                  text={`Import (${csvPreview.validRows.length})`}
                  loading={importing}
                  onPress={handleRunCsvImport}
                />
              </View>
            )}
          </View>
          {csvPreview && (
            <View style={styles.mt10}>
              <StatusBadge
                label={`Valid: ${csvPreview.validRows.length} • Error: ${csvPreview.errors.length}`}
                tone={csvPreview.errors.length > 0 ? 'warning' : 'success'}
              />
              {csvPreview.errors.map((err) => (
                <ThemedText key={err.lineNumber} type="caption" themeColor="danger" style={styles.mt4}>
                  Line {err.lineNumber}: {err.reason}
                </ThemedText>
              ))}
            </View>
          )}
        </Card>
      </FormSheetModal>

      <ConfirmDialog
        visible={Boolean(pendingToggle)}
        title={
          pendingToggle?.currentStatus === 'active' ? 'Tangguhkan Akun?' : 'Aktifkan Kembali Akun?'
        }
        message={
          pendingToggle?.currentStatus === 'active'
            ? `Akun ${pendingToggle.name} tidak akan dapat login ke EduCBT sampai diaktifkan kembali.`
            : `Akun ${pendingToggle?.name ?? ''} akan diaktifkan kembali dan dapat login ke EduCBT.`
        }
        confirmLabel={pendingToggle?.currentStatus === 'active' ? 'Ya, Suspend' : 'Ya, Activate'}
        danger={pendingToggle?.currentStatus === 'active'}
        loading={toggling}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setPendingToggle(null)}
      />
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  mt4: { marginTop: 4 },
  mt10: { marginTop: 10 },
  card: { marginBottom: 14, padding: 16 },
  roleRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  roleBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex1: { flex: 1 },
  csvInput: { minHeight: 110, textAlignVertical: 'top' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  rowActions: { flexDirection: 'row', gap: 6 },
  miniBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm },
});
