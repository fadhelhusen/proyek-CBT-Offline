import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import {
  DashboardMetricCard,
  DashboardMetricGrid,
  RoleSidebarLayout,
} from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getTeacherSidebarSections } from '@/constants/roleNavigation';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { faceAiService } from '@/services/faceAiService';
import { useAuth } from '@/stores/AuthContext';

export default function TeacherDashboardScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banks, setBanks] = useState<Array<Record<string, unknown>>>([]);
  const [exams, setExams] = useState<Array<Record<string, unknown>>>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string; academic_year: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [violations, setViolations] = useState<Array<Record<string, unknown>>>([]);
  const [results, setResults] = useState<Array<Record<string, unknown>>>([]);
  const [proctorVerified, setProctorVerified] = useState(false);

  const loadAll = useCallback(async () => {
    if (!schoolId) return;
    try {
      const [b, e, c, s, v, r, pv] = await Promise.all([
        academicService.listQuestionBanks(schoolId),
        academicService.listStaffExams(schoolId),
        academicService.listClasses(schoolId),
        academicService.listSubjects(schoolId),
        academicService.listExamViolations(schoolId),
        academicService.listExamResults(schoolId),
        session?.user_id
          ? faceAiService.getProctorVerificationStatus(session.user_id, schoolId)
          : Promise.resolve({ verified: false }),
      ]);
      setBanks(b);
      setExams(e);
      setClasses(c);
      setSubjects(s);
      setViolations(v);
      setResults(r);
      setProctorVerified(pv.verified);
    } finally {
      setLoading(false);
    }
  }, [schoolId, session?.user_id]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll]),
  );

  const publishedExams = exams.filter((e) => e.status === 'published');
  const reviewNeeded = results.filter((r) => r.review_status === 'review_required');
  const avgScore =
    results.length > 0
      ? (results.reduce((acc, r) => acc + Number(r.score ?? 0), 0) / results.length).toFixed(1)
      : '—';

  const sections = getTeacherSidebarSections({
    banks: banks.length,
    exams: exams.length,
    violations: violations.length,
    results: results.length,
  });

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Dashboard Guru"
      pageSubtitle={`${session?.profile.full_name ?? ''} • Panel Akademik & Pengawasan`}
      activeKey="dashboard"
      sections={sections}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await loadAll();
        setRefreshing(false);
      }}
    >
      {loading ? (
        <StateView mode="loading" title="Loading metrics..." />
      ) : (
        <>
          <DashboardMetricGrid>
            <DashboardMetricCard
              label="Bank Soal"
              value={banks.length}
              hint={`${subjects.length} mapel`}
              icon="library-outline"
              tone="info"
              onPress={() => router.push('/(teacher)/questions')}
            />
            <DashboardMetricCard
              label="Ujian Published"
              value={publishedExams.length}
              hint={`Total ${exams.length} ujian`}
              icon="document-text-outline"
              tone="success"
              onPress={() => router.push('/(teacher)/exams')}
            />
            <DashboardMetricCard
              label="Hasil Dinilai"
              value={results.length}
              hint={`Avg score: ${avgScore}`}
              icon="stats-chart-outline"
              tone="info"
              onPress={() => router.push('/(teacher)/results')}
            />
            <DashboardMetricCard
              label="Log Proctoring"
              value={violations.length}
              hint={`${reviewNeeded.length} perlu review`}
              icon="shield-checkmark-outline"
              tone={violations.length > 0 ? 'warning' : 'success'}
              onPress={() => router.push('/(teacher)/proctoring')}
            />
          </DashboardMetricGrid>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">AI Verifikasi Pengawas</ThemedText>
              <StatusBadge
                label={proctorVerified ? 'Terverifikasi ✓' : 'Belum Scan'}
                tone={proctorVerified ? 'success' : 'warning'}
                icon={proctorVerified ? 'shield-checkmark' : 'scan-outline'}
              />
            </View>
            <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
              Deteksi wajah on-device khusus Pengawas (siswa tidak perlu scan wajah).
            </ThemedText>
            <View style={[styles.actionGrid, styles.mt8]}>
              <View style={styles.actionCell}>
                <GradientButton
                  text={proctorVerified ? 'Status AI Pengawas' : 'Verifikasi Wajah Pengawas'}
                  icon="scan-outline"
                  variant={proctorVerified ? 'outline' : 'primary'}
                  onPress={() => router.push('/(teacher)/face-verify')}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Quick Actions</ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                {classes.length} kelas • {subjects.length} mapel
              </ThemedText>
            </View>
            <View style={styles.actionGrid}>
              <View style={styles.actionCell}>
                <GradientButton
                  text="Bank Soal / CSV"
                  icon="library-outline"
                  onPress={() => router.push('/(teacher)/questions')}
                />
              </View>
              <View style={styles.actionCell}>
                <GradientButton
                  text="Ujian & Token Soal"
                  icon="key-outline"
                  variant="outline"
                  onPress={() => router.push('/(teacher)/exams')}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Daftar Ujian & Paket</ThemedText>
              <Pressable onPress={() => router.push('/(teacher)/exams')}>
                <ThemedText type="linkPrimary">Kelola</ThemedText>
              </Pressable>
            </View>
            {exams.length === 0 ? (
              <ThemedText type="caption" themeColor="textMuted" style={styles.mt8}>
                Belum ada ujian terdaftar.
              </ThemedText>
            ) : (
              exams.slice(0, 6).map((ex) => {
                const subj = (ex.subjects as { name?: string } | null)?.name ?? '-';
                const pkgs = (ex.exam_packages as Array<Record<string, unknown>> | null) ?? [];
                const curPkg = pkgs.find((p) => p.is_current === true);
                return (
                  <View
                    key={String(ex.id)}
                    style={[styles.listRow, { borderTopColor: theme.surfaceBorder }]}
                  >
                    <View style={styles.flex1}>
                      <ThemedText type="smallBold" numberOfLines={1}>
                        {String(ex.title)}
                      </ThemedText>
                      <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                        {subj} • {String(ex.duration_minutes)}m • Paket:{' '}
                        {curPkg ? `v${String(curPkg.version)}` : 'Draft'} • Token Soal:{' '}
                        {ex.access_token_hint ? String(ex.access_token_hint) : 'None'}
                      </ThemedText>
                    </View>
                    <StatusBadge
                      label={String(ex.status).toUpperCase()}
                      tone={ex.status === 'published' ? 'success' : 'neutral'}
                    />
                  </View>
                );
              })
            )}
          </Card>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Log Proctoring Terbaru</ThemedText>
              <Pressable onPress={() => router.push('/(teacher)/proctoring')}>
                <ThemedText type="linkPrimary">Semua Log</ThemedText>
              </Pressable>
            </View>
            <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
              Note: Token Unlock Sesi Terkunci dikelola eksklusif oleh Operator Sekolah.
            </ThemedText>
            {violations.length === 0 ? (
              <ThemedText type="caption" themeColor="success" style={styles.mt8}>
                Tidak ada pelanggaran tercatat.
              </ThemedText>
            ) : (
              violations.slice(0, 5).map((v) => (
                <View
                  key={String(v.id)}
                  style={[styles.listRow, { borderTopColor: theme.surfaceBorder }]}
                >
                  <View style={styles.flex1}>
                    <ThemedText type="smallBold">{String(v.event_type)}</ThemedText>
                    <ThemedText type="caption" themeColor="textMuted">
                      {v.occurred_at_client
                        ? new Date(String(v.occurred_at_client)).toLocaleString('id-ID')
                        : '-'}
                    </ThemedText>
                  </View>
                  <StatusBadge label="Log" tone="warning" />
                </View>
              ))
            )}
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
    marginBottom: 8,
  },
  flex1: { flex: 1 },
  actionGrid: { flexDirection: 'row', gap: 10 },
  actionCell: { flex: 1 },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
});
