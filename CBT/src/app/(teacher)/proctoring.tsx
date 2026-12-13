import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getTeacherSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { buildCsvDocument, exportCsvFile } from '@/utils/csvTransfer';

/**
 * Teacher/Proctor Violation Log monitor (Read & Export only).
 * Session Unlock Token issuance is restricted exclusively to School Operator.
 */
export default function TeacherProctoringScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [violations, setViolations] = useState<Array<Record<string, unknown>>>([]);

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const violRows = await academicService.listExamViolations(schoolId);
      setViolations(violRows);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleExportLogsCsv() {
    const csv = buildCsvDocument(
      ['id', 'event_type', 'occurred_at_client', 'received_at', 'attempt_id'],
      violations.map((v) => [
        v.id,
        v.event_type,
        v.occurred_at_client,
        v.received_at,
        v.attempt_id,
      ]),
    );
    await exportCsvFile(`proctoring-logs-${school?.code ?? 'school'}.csv`, csv);
    showToast({
      tone: 'success',
      message: `Export ${violations.length} log proctoring CSV berhasil.`,
    });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Log Proctoring"
      pageSubtitle="Audit pelanggaran sesi peserta (Token Unlock Sesi khusus Operator Sekolah)"
      activeKey="proctoring"
      sections={getTeacherSidebarSections({ violations: violations.length })}
      onRefresh={loadData}
    >
      <View style={[styles.infoBox, { backgroundColor: theme.infoTint }]}>
        <ThemedText type="caption" themeColor="info" style={{ fontWeight: '600' }}>
          Policy: Penerbitan Token Unlock Sesi Terkunci (SUSPENDED) hanya dapat dilakukan oleh
          Operator Sekolah melalui menu "Token Unlock Sesi".
        </ThemedText>
      </View>

      {violations.length > 0 && (
        <View style={styles.mb12}>
          <GradientButton
            text={`Export Log Proctoring CSV (${violations.length})`}
            icon="download-outline"
            variant="outline"
            onPress={handleExportLogsCsv}
          />
        </View>
      )}

      {loading ? (
        <StateView mode="loading" title="Loading proctoring logs..." />
      ) : violations.length === 0 ? (
        <StateView
          mode="empty"
          title="Belum ada log pelanggaran"
          description="Event pelanggaran (network reconnect, app background, override) akan tampil setelah peserta sync."
        />
      ) : (
        <Card style={styles.card}>
          {violations.map((v, idx) => (
            <View
              key={String(v.id)}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder },
              ]}
            >
              <View style={styles.flex1}>
                <ThemedText type="smallBold">{String(v.event_type)}</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  Client:{' '}
                  {v.occurred_at_client
                    ? new Date(String(v.occurred_at_client)).toLocaleString('id-ID')
                    : '-'}{' '}
                  • Attempt: {String(v.attempt_id).slice(0, 8)}
                </ThemedText>
              </View>
              <StatusBadge label="Audit" tone="warning" />
            </View>
          ))}
        </Card>
      )}
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  infoBox: { padding: 12, borderRadius: Radius.md, marginBottom: 14 },
  mb12: { marginBottom: 12 },
  card: { padding: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 10,
  },
  flex1: { flex: 1 },
});
