import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getDeveloperSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function DeveloperLoginAsScreen() {
  const theme = useTheme();
  const { startLoginAs } = useAuth();

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<
    Awaited<ReturnType<typeof academicService.listImpersonatableUsers>>
  >([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'school_operator' | 'teacher' | 'student'>(
    'ALL',
  );
  const [query, setQuery] = useState('');
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await academicService.listImpersonatableUsers();
      setUsers(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat daftar akun.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.login_identifier ?? '').toLowerCase().includes(q) ||
        u.school.code.toLowerCase().includes(q) ||
        u.school.name.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, query]);

  async function handleImpersonate(item: (typeof users)[number]) {
    setSwitchingId(item.membership_id);
    setError('');
    try {
      const nextCtx = await startLoginAs(item);
      router.replace(getDashboardRouteForRole(nextCtx.activeRole));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal Login As.');
    } finally {
      setSwitchingId(null);
    }
  }

  return (
    <RoleSidebarLayout
      roleLabel="Operator Developer"
      roleTone="info"
      roleIcon="terminal"
      organizationTitle="EduCBT Platform"
      organizationSub="Full Role Impersonation"
      pageTitle="Login As (All Roles)"
      pageSubtitle="Switch session ke Operator Sekolah, Guru/Pengawas, atau Siswa (tercatat di Audit Log)"
      activeKey="login-as"
      sections={getDeveloperSidebarSections()}
      onRefresh={load}
    >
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
          placeholder="Cari nama, NISN/username, atau kode sekolah..."
          placeholderTextColor={theme.textSoft}
          style={[styles.searchInput, { color: theme.text }]}
        />
      </View>

      <View style={styles.chipRow}>
        {[
          { id: 'ALL', label: 'Semua' },
          { id: 'school_operator', label: 'Operator Sekolah' },
          { id: 'teacher', label: 'Guru / Pengawas' },
          { id: 'student', label: 'Siswa' },
        ].map((f) => {
          const active = roleFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setRoleFilter(f.id as typeof roleFilter)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.surfaceBorder,
                },
              ]}
            >
              <ThemedText
                type="caption"
                style={{ color: active ? theme.textOnPrimary : theme.textSecondary, fontWeight: '600' }}
              >
                {f.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {!!error && (
        <View style={[styles.errBox, { backgroundColor: theme.dangerTint }]}>
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        </View>
      )}

      {loading ? (
        <StateView mode="loading" title="Loading accounts..." />
      ) : filtered.length === 0 ? (
        <StateView mode="empty" title="Tidak ada akun ditemukan" />
      ) : (
        <Card style={styles.listCard}>
          {filtered.map((item, idx) => (
            <View
              key={item.membership_id}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder },
              ]}
            >
              <View style={styles.flex1}>
                <ThemedText type="smallBold">{item.full_name}</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  {item.school.code} • {item.login_identifier ?? '-'} • {item.role.toUpperCase()}
                </ThemedText>
              </View>
              <StatusBadge
                label={item.role}
                tone={
                  item.role === 'school_operator'
                    ? 'warning'
                    : item.role === 'teacher'
                      ? 'info'
                      : 'success'
                }
              />
              <Pressable
                onPress={() => handleImpersonate(item)}
                disabled={switchingId === item.membership_id}
                style={[styles.btn, { backgroundColor: theme.primary }]}
              >
                <ThemedText type="caption" style={styles.btnText}>
                  {switchingId === item.membership_id ? '...' : 'Login As'}
                </ThemedText>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill, borderWidth: 1 },
  errBox: { padding: 10, borderRadius: Radius.md, marginBottom: 12 },
  listCard: { padding: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  flex1: { flex: 1 },
  btn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.sm },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
});
