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
import { getDeveloperSidebarSections } from '@/constants/roleNavigation';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';

export default function DeveloperDashboardScreen() {
  const theme = useTheme();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof academicService.getPlatformOverview>
  > | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await academicService.getPlatformOverview();
      setOverview(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadOverview();
    }, [loadOverview]),
  );

  const totalActiveExams =
    overview?.schools.reduce((acc, s) => acc + Number(s.active_exam_count ?? 0), 0) ?? 0;

  const sections = getDeveloperSidebarSections({
    schools: overview?.total_schools,
    breakGlass: overview?.break_glass_logs.length,
  });

  return (
    <RoleSidebarLayout
      roleLabel="Operator Developer"
      roleTone="info"
      roleIcon="terminal"
      organizationTitle="EduCBT Platform"
      organizationSub="Multi-Tenant Control Plane"
      pageTitle="Dashboard Platform"
      pageSubtitle="Health, tenant metrics, Login As (All Roles) & Break-Glass"
      activeKey="dashboard"
      sections={sections}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await loadOverview();
        setRefreshing(false);
      }}
    >
      {loading || !overview ? (
        <StateView mode="loading" title="Loading platform telemetry..." />
      ) : (
        <>
          <DashboardMetricGrid>
            <DashboardMetricCard
              label="Active Tenants"
              value={`${overview.active_schools}/${overview.total_schools}`}
              hint="RLS Multi-Tenant"
              icon="business-outline"
              tone="success"
              onPress={() => router.push('/(developer-operator)/schools')}
            />
            <DashboardMetricCard
              label="Active Users"
              value={overview.total_users}
              hint={`Min App v${overview.min_app_version}`}
              icon="people-outline"
              tone="info"
              onPress={() => router.push('/(developer-operator)/login-as')}
            />
            <DashboardMetricCard
              label="Published Exams"
              value={totalActiveExams}
              hint={`${overview.total_attempts} synced attempts`}
              icon="document-text-outline"
              tone="info"
            />
            <DashboardMetricCard
              label="Break-Glass"
              value={overview.break_glass_logs.length}
              hint={`Health: ${overview.service_health}`}
              icon="shield-outline"
              tone={overview.break_glass_logs.length > 0 ? 'warning' : 'success'}
              onPress={() => router.push('/(developer-operator)/monitoring')}
            />
          </DashboardMetricGrid>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Quick Actions</ThemedText>
              <StatusBadge label={overview.service_health.toUpperCase()} tone="success" icon="pulse" />
            </View>
            <View style={styles.actionRow}>
              <View style={styles.flex1}>
                <GradientButton
                  text="Login As (All Roles)"
                  icon="swap-horizontal-outline"
                  onPress={() => router.push('/(developer-operator)/login-as')}
                />
              </View>
              <View style={styles.flex1}>
                <GradientButton
                  text="Manage Tenants"
                  icon="business-outline"
                  variant="outline"
                  onPress={() => router.push('/(developer-operator)/schools')}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.sectionCard}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Tenants ({overview.schools.length})</ThemedText>
              <Pressable onPress={() => router.push('/(developer-operator)/schools')}>
                <ThemedText type="linkPrimary">Kelola</ThemedText>
              </Pressable>
            </View>
            {overview.schools.map((s) => (
              <View
                key={s.id}
                style={[styles.listRow, { borderTopColor: theme.surfaceBorder }]}
              >
                <View style={styles.flex1}>
                  <ThemedText type="smallBold">
                    {s.name} ({s.code})
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textMuted">
                    Users: {s.member_count} • Active Exams: {s.active_exam_count} • Attempts:{' '}
                    {s.attempt_count}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSoft">
                    Sync:{' '}
                    {s.last_heartbeat?.last_sync_at
                      ? new Date(s.last_heartbeat.last_sync_at).toLocaleString('id-ID')
                      : 'N/A'}
                  </ThemedText>
                </View>
                <StatusBadge
                  label={s.status.toUpperCase()}
                  tone={s.status === 'active' ? 'success' : 'danger'}
                />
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
});
