import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getDeveloperSidebarSections } from '@/constants/roleNavigation';
import { academicService } from '@/services/academicService';
import { useToast } from '@/stores/ToastContext';

export default function DeveloperMonitoringScreen() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof academicService.getPlatformOverview>
  > | null>(null);
  const [showBreakGlassModal, setShowBreakGlassModal] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    const data = await academicService.getPlatformOverview();
    setOverview(data);
    if (!selectedSchoolId && data.schools[0]) {
      setSelectedSchoolId(data.schools[0].id);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleBreakGlass() {
    if (!selectedSchoolId) return;
    setSubmitting(true);
    setFormError('');
    try {
      await academicService.requestBreakGlassAccess({
        schoolId: selectedSchoolId,
        purpose,
        durationMinutes: 30,
      });
      setPurpose('');
      setShowBreakGlassModal(false);
      showToast({
        tone: 'success',
        message: 'Akses Break-Glass dicatat di audit log (berlaku 30 menit).',
      });
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal mencatat permintaan break-glass.';
      setFormError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Developer"
      roleTone="info"
      roleIcon="terminal"
      organizationTitle="EduCBT Platform"
      organizationSub="Telemetri & Audit Keamanan"
      pageTitle="Heartbeat & Break-Glass"
      pageSubtitle="Pantau sinkronisasi tenant & catat akses dukungan khusus secara diaudit"
      activeKey="monitoring"
      sections={getDeveloperSidebarSections({
        schools: overview?.total_schools,
        breakGlass: overview?.break_glass_logs.length,
      })}
      onRefresh={load}
    >
      <View style={styles.mb14}>
        <GradientButton
          text="+ Ajukan Break-Glass Access"
          icon="shield-checkmark-outline"
          onPress={() => {
            setFormError('');
            setShowBreakGlassModal(true);
          }}
        />
      </View>

      <Card style={styles.card}>
        <ThemedText type="subtitle" style={styles.mb10}>
          Status Sinkronisasi per Sekolah ({overview?.schools.length ?? 0})
        </ThemedText>
        {(overview?.schools ?? []).map((s) => (
          <View key={s.id} style={styles.row}>
            <View style={styles.flex1}>
              <ThemedText type="smallBold">
                {s.name} ({s.code})
              </ThemedText>
              <ThemedText type="caption" themeColor="textMuted">
                Sync terakhir:{' '}
                {s.last_heartbeat?.last_sync_at
                  ? new Date(s.last_heartbeat.last_sync_at).toLocaleString('id-ID')
                  : 'Belum ada heartbeat'}
              </ThemedText>
            </View>
            <StatusBadge
              label={s.last_heartbeat?.service_status ?? 'unknown'}
              tone={s.last_heartbeat?.service_status === 'healthy' ? 'success' : 'neutral'}
            />
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <ThemedText type="subtitle" style={styles.mb10}>
          Riwayat Break-Glass ({overview?.break_glass_logs.length ?? 0})
        </ThemedText>
        {(overview?.break_glass_logs ?? []).length === 0 ? (
          <ThemedText type="caption" themeColor="textMuted">
            Belum ada permintaan akses break-glass.
          </ThemedText>
        ) : (
          (overview?.break_glass_logs ?? []).map((bg) => (
            <View key={bg.id} style={styles.row}>
              <View style={styles.flex1}>
                <ThemedText type="caption">{bg.purpose}</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  {new Date(bg.created_at).toLocaleString('id-ID')}
                </ThemedText>
              </View>
              <StatusBadge label={bg.status} tone="warning" />
            </View>
          ))
        )}
      </Card>

      <FormSheetModal
        visible={showBreakGlassModal}
        title="Ajukan Break-Glass Access"
        subtitle="Tercatat permanen di audit log • Berlaku 30 menit"
        onClose={() => setShowBreakGlassModal(false)}
      >
        <Card style={styles.card}>
          <SearchableDropdown
            label="Sekolah Target"
            placeholder="Pilih tenant sekolah..."
            searchPlaceholder="Cari nama atau kode sekolah..."
            options={(overview?.schools ?? []).map((s) => ({
              value: s.id,
              label: s.name,
              subtitle: `Kode: ${s.code} • ${s.member_count} pengguna`,
              badge: s.code,
            }))}
            value={selectedSchoolId || null}
            onSelect={setSelectedSchoolId}
            emptyText="Tenant sekolah tidak ditemukan."
          />

          <InputField
            label="Alasan & Tiket Dukungan (Min. 10 karakter)"
            placeholder="Contoh: Tiket #402 investigasi kegagalan sinkronisasi paket SMAN01"
            value={purpose}
            onChangeText={setPurpose}
            error={formError}
          />

          <GradientButton
            text="Ajukan & Catat Break-Glass (30 Menit)"
            icon="shield-checkmark-outline"
            loading={submitting}
            onPress={handleBreakGlass}
          />
        </Card>
      </FormSheetModal>
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  mb10: { marginBottom: 10 },
  mb14: { marginBottom: 14 },
  card: { marginBottom: 14, padding: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(148,163,184,0.3)',
    gap: 8,
  },
  flex1: { flex: 1 },
});
