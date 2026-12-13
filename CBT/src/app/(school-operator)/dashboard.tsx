import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import {
  DashboardMetricCard,
  DashboardMetricGrid,
  RoleSidebarLayout,
} from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getSchoolOperatorSidebarSections } from '@/constants/roleNavigation';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';

export default function SchoolOperatorDashboardScreen() {
  const theme = useTheme();
  const { session, refreshSession } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof academicService.getSchoolOverview>
  > | null>(null);
  const [members, setMembers] = useState<Array<Record<string, unknown>>>([]);
  const [exams, setExams] = useState<Array<Record<string, unknown>>>([]);
  const [tokenCount, setTokenCount] = useState(0);

  const settings = (school?.settings ?? {}) as Record<string, unknown>;
  const [schoolNameEdit, setSchoolNameEdit] = useState(school?.name ?? '');
  const [addressEdit, setAddressEdit] = useState(String(settings.address ?? ''));
  const [yearEdit, setYearEdit] = useState(String(settings.academic_year ?? '2026/2027'));
  const [savingSchool, setSavingSchool] = useState(false);
  const [msg, setMsg] = useState('');

  const loadOverview = useCallback(async () => {
    if (!schoolId) return;
    try {
      const [ov, mems, exs, toks] = await Promise.all([
        academicService.getSchoolOverview(schoolId),
        academicService.listSchoolMembers(schoolId),
        academicService.listStaffExams(schoolId),
        academicService.listProctorTokens(schoolId, null),
      ]);
      setOverview(ov);
      setMembers(mems);
      setExams(exs);
      setTokenCount(toks.length);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useFocusEffect(
    useCallback(() => {
      loadOverview();
    }, [loadOverview]),
  );

  async function handleUpdateSchool() {
    if (!schoolId || schoolNameEdit.trim().length < 3) return;
    setSavingSchool(true);
    setMsg('');
    try {
      await academicService.updateSchoolProfile(schoolId, schoolNameEdit, {
        ...settings,
        address: addressEdit.trim(),
        academic_year: yearEdit.trim(),
      });
      await refreshSession();
      setMsg('Config tenant sekolah tersimpan.');
      await loadOverview();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Gagal update config sekolah.');
    } finally {
      setSavingSchool(false);
    }
  }

  const enrolledFaceCount = members.filter((m) => {
    const sp = m.student_profiles as { face_enrollment_status?: string } | null;
    return sp?.face_enrollment_status === 'enrolled';
  }).length;

  const sections = getSchoolOperatorSidebarSections({
    members: members.length,
    classes: overview?.class_count,
    exams: overview?.exam_count,
    tokens: tokenCount,
  });

  return (
    <RoleSidebarLayout
      roleLabel="Operator Sekolah"
      roleTone="info"
      roleIcon="business"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Dashboard Operator Sekolah"
      pageSubtitle={`Tenant ${school?.code ?? ''} • Administrasi, Token Unlock & Audit`}
      activeKey="dashboard"
      sections={sections}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await loadOverview();
        setRefreshing(false);
      }}
    >
      {loading ? (
        <StateView mode="loading" title="Loading school telemetry..." />
      ) : (
        <>
          <DashboardMetricGrid>
            <DashboardMetricCard
              label="Siswa Aktif"
              value={overview?.student_count ?? 0}
              hint={`${enrolledFaceCount} face enrolled`}
              icon="people-outline"
              tone="info"
              onPress={() => router.push('/(school-operator)/users')}
            />
            <DashboardMetricCard
              label="Guru / Pengawas"
              value={overview?.teacher_count ?? 0}
              hint={`${overview?.class_count ?? 0} kelas • ${overview?.subject_count ?? 0} mapel`}
              icon="school-outline"
              tone="info"
              onPress={() => router.push('/(school-operator)/academics')}
            />
            <DashboardMetricCard
              label="Token Unlock"
              value={tokenCount}
              hint="Single-use SHA-256"
              icon="key-outline"
              tone="warning"
              onPress={() => router.push('/(school-operator)/unlock-tokens')}
            />
            <DashboardMetricCard
              label="Ujian & Sync"
              value={`${overview?.published_exam_count ?? 0}/${overview?.exam_count ?? 0}`}
              hint={`${overview?.attempt_count ?? 0} submit • ${overview?.violation_count ?? 0} log`}
              icon="analytics-outline"
              tone="success"
              onPress={() => router.push('/(school-operator)/exams')}
            />
          </DashboardMetricGrid>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Quick Actions</ThemedText>
              <StatusBadge label="RLS Isolated" tone="success" icon="lock-closed" />
            </View>
            <View style={styles.actionRow}>
              <View style={styles.flex1}>
                <GradientButton
                  text="Token Unlock Sesi"
                  icon="key-outline"
                  onPress={() => router.push('/(school-operator)/unlock-tokens')}
                />
              </View>
              <View style={styles.flex1}>
                <GradientButton
                  text="Akun, CSV & Login As"
                  icon="people-outline"
                  variant="outline"
                  onPress={() => router.push('/(school-operator)/users')}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Ujian Aktif Sekolah ({exams.length})</ThemedText>
              <Pressable onPress={() => router.push('/(school-operator)/exams')}>
                <ThemedText type="linkPrimary">Monitoring</ThemedText>
              </Pressable>
            </View>
            {exams.slice(0, 5).map((ex) => {
              const subj = (ex.subjects as { name?: string } | null)?.name ?? '-';
              return (
                <View
                  key={String(ex.id)}
                  style={[styles.listRow, { borderTopColor: theme.surfaceBorder }]}
                >
                  <View style={styles.flex1}>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {String(ex.title)}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textMuted">
                      {subj} • {String(ex.duration_minutes)}m • Token Soal:{' '}
                      {ex.access_token_hint ? String(ex.access_token_hint) : 'None'}
                    </ThemedText>
                  </View>
                  <StatusBadge
                    label={String(ex.status).toUpperCase()}
                    tone={ex.status === 'published' ? 'success' : 'neutral'}
                  />
                </View>
              );
            })}
          </Card>

          <Card style={styles.sectionCard}>
            <ThemedText type="subtitle" style={styles.mb10}>
              Config Tenant Sekolah
            </ThemedText>
            <InputField label="Nama Sekolah" value={schoolNameEdit} onChangeText={setSchoolNameEdit} />
            <InputField label="Alamat" value={addressEdit} onChangeText={setAddressEdit} />
            <InputField label="Tahun Ajaran" value={yearEdit} onChangeText={setYearEdit} />
            {!!msg && (
              <ThemedText type="caption" themeColor="primary" style={styles.mb10}>
                {msg}
              </ThemedText>
            )}
            <GradientButton
              text="Save Config"
              variant="outline"
              loading={savingSchool}
              onPress={handleUpdateSchool}
            />
          </Card>

          <Card style={styles.sectionCard}>
            <ThemedText type="subtitle" style={styles.mb8}>
              Audit Log ({overview?.recent_audit_logs.length ?? 0})
            </ThemedText>
            {(overview?.recent_audit_logs ?? []).slice(0, 8).map((log) => (
              <View
                key={log.id}
                style={[styles.listRow, { borderTopColor: theme.surfaceBorder }]}
              >
                <View style={styles.flex1}>
                  <ThemedText type="smallBold">{log.action}</ThemedText>
                  <ThemedText type="caption" themeColor="textMuted">
                    {log.entity_table} • {new Date(log.created_at).toLocaleString('id-ID')}
                  </ThemedText>
                </View>
                <StatusBadge label={`#${log.id}`} tone="neutral" />
              </View>
            ))}
          </Card>
        </>
      )}
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  sectionCard: { marginBottom: 14, padding: 16 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  flex1: { flex: 1 },
  actionRow: { flexDirection: 'row', gap: 10 },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  mb8: { marginBottom: 8 },
  mb10: { marginBottom: 10 },
});
