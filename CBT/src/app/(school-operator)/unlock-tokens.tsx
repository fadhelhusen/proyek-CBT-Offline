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
import { getSchoolOperatorSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { copyOrShareText } from '@/utils/clipboard';

export default function SchoolOperatorUnlockTokensScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';

  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<Array<{ id: string; title: string }>>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [tokens, setTokens] = useState<
    Array<{ id: string; token_jti: string; expires_at: string; note: string | null }>
  >([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [note, setNote] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [latestPlaintext, setLatestPlaintext] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [examRows, tokRows] = await Promise.all([
        academicService.listStaffExams(schoolId),
        academicService.listProctorTokens(schoolId, selectedExamId),
      ]);
      setExams(examRows.map((e) => ({ id: String(e.id), title: String(e.title) })));
      setTokens(tokRows);
    } finally {
      setLoading(false);
    }
  }, [schoolId, selectedExamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleIssueToken() {
    setError('');
    setIssuing(true);
    try {
      const res = await academicService.issueProctorToken({
        schoolId,
        examId: selectedExamId,
        expiresInHours: 12,
        note: note || (selectedExamId ? 'Unlock token per ujian' : 'Unlock token semua ujian sekolah'),
      });
      setLatestPlaintext(res.plaintextToken);
      setNote('');
      setShowCreateModal(false);
      showToast({
        tone: 'success',
        message: `Token unlock ${res.plaintextToken} dibuat (single-use, TTL 12 jam).`,
      });
      await loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menerbitkan token unlock.';
      setError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setIssuing(false);
    }
  }

  async function handleCopyToken(token: string) {
    const mode = await copyOrShareText(token, 'Token Unlock Operator Sekolah');
    showToast({
      tone: 'success',
      message: mode === 'copied' ? `Token ${token} disalin.` : `Token ${token} dibagikan.`,
    });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Sekolah"
      roleTone="info"
      roleIcon="business"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Token Unlock Sesi Terkunci"
      pageSubtitle="Eksklusif Operator Sekolah • Single-use • Disimpan SHA-256"
      activeKey="unlock-tokens"
      sections={getSchoolOperatorSidebarSections({ tokens: tokens.length })}
      onRefresh={loadData}
    >
      <View style={styles.mb14}>
        <GradientButton
          text="+ Generate Token Unlock Sesi"
          icon="key-outline"
          onPress={() => {
            setError('');
            setShowCreateModal(true);
          }}
        />
      </View>

      {latestPlaintext && (
        <View style={[styles.tokenBox, { backgroundColor: theme.successTint }]}>
          <View style={styles.rowBetween}>
            <ThemedText type="caption" themeColor="success" style={{ fontWeight: '700', flex: 1 }}>
              PLAINTEXT TOKEN (TAMPIL SEKALI — SIMPAN DI OPERATOR):
            </ThemedText>
            <Pressable
              onPress={() => handleCopyToken(latestPlaintext)}
              style={[styles.copyBtn, { backgroundColor: theme.surface }]}
              accessibilityRole="button"
              accessibilityLabel={`Salin token unlock ${latestPlaintext}`}
            >
              <Ionicons name="copy-outline" size={15} color={theme.success} />
              <ThemedText type="caption" themeColor="success" style={{ fontWeight: '700' }}>
                Copy
              </ThemedText>
            </Pressable>
          </View>
          <ThemedText type="hero" themeColor="success" style={styles.mt4}>
            {latestPlaintext}
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.mt4}>
            TTL: 12 jam • Max Uses: 1 • Hash SHA-256 otomatis di-sync ke perangkat siswa.
          </ThemedText>
        </View>
      )}

      {loading ? (
        <StateView mode="loading" title="Loading unlock token hashes..." />
      ) : (
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <ThemedText type="subtitle">Token Aktif ({tokens.length})</ThemedText>
            <StatusBadge label="SHA-256 Only" tone="info" icon="lock-closed" />
          </View>

          <SearchableDropdown
            label="Filter Scope Ujian"
            placeholder="Pilih scope ujian..."
            searchPlaceholder="Cari judul ujian..."
            options={[
              { value: '__ALL__', label: 'Semua Ujian Sekolah', badge: 'Global' },
              ...exams.map((ex) => ({ value: ex.id, label: ex.title })),
            ]}
            value={selectedExamId ?? '__ALL__'}
            onSelect={(val) => setSelectedExamId(val === '__ALL__' ? null : val)}
            emptyText="Ujian tidak ditemukan."
          />

          {tokens.length === 0 ? (
            <ThemedText type="caption" themeColor="textMuted" style={styles.mt10}>
              Belum ada token unlock aktif untuk scope ini.
            </ThemedText>
          ) : (
            tokens.map((t) => (
              <View key={t.id} style={[styles.tokenRow, { borderTopColor: theme.surfaceBorder }]}>
                <View style={styles.flex1}>
                  <ThemedText type="code">JTI: {t.token_jti.slice(0, 12)}</ThemedText>
                  <ThemedText type="caption" themeColor="textMuted">
                    {t.note || 'Unlock Token'} • Exp {new Date(t.expires_at).toLocaleString('id-ID')}
                  </ThemedText>
                </View>
                <StatusBadge label="Unused" tone="success" />
              </View>
            ))
          )}
        </Card>
      )}

      <FormSheetModal
        visible={showCreateModal}
        title="Generate Token Unlock Sesi"
        subtitle="Token single-use berlaku 12 jam (disimpan SHA-256)"
        onClose={() => setShowCreateModal(false)}
      >
        <Card style={styles.card}>
          <SearchableDropdown
            label="Scope Token Unlock"
            placeholder="Pilih scope token..."
            searchPlaceholder="Cari judul ujian..."
            options={[
              { value: '__ALL__', label: 'Semua Ujian Sekolah', badge: 'Global' },
              ...exams.map((ex) => ({ value: ex.id, label: ex.title })),
            ]}
            value={selectedExamId ?? '__ALL__'}
            onSelect={(val) => setSelectedExamId(val === '__ALL__' ? null : val)}
            emptyText="Ujian tidak ditemukan."
          />

          <InputField
            label="Catatan Token (Opsional)"
            placeholder="Contoh: Ruang 01 - Sesi Pagi"
            value={note}
            onChangeText={setNote}
            error={error}
          />

          <GradientButton
            text="Generate Token Sekarang"
            icon="key-outline"
            loading={issuing}
            onPress={handleIssueToken}
          />
        </Card>
      </FormSheetModal>
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  mb14: { marginBottom: 14 },
  card: { marginBottom: 14, padding: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill },
  tokenBox: { marginBottom: 14, padding: 14, borderRadius: Radius.md },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  flex1: { flex: 1 },
  mt4: { marginTop: 4 },
  mt10: { marginTop: 10 },
});
