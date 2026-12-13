import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { validateSchoolCode } from '@/domain/validators';
import { useTheme } from '@/hooks/use-theme';
import { authService } from '@/services/authService';
import { useAuth } from '@/stores/AuthContext';
import type { SchoolSummary } from '@/types/educbt';

export default function SelectSchoolScreen() {
  const theme = useTheme();
  const { setSelectedSchool } = useAuth();
  const [schools, setSchools] = useState<SchoolSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [schoolCode, setSchoolCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [resolving, setResolving] = useState(false);

  const loadSchools = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const items = await authService.listActiveSchools();
      setSchools(items);
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Gagal memuat daftar sekolah.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadSchools();
  }, [loadSchools]);

  async function handleChooseSchool(school: SchoolSummary) {
    await setSelectedSchool(school);
    router.push('/(auth)/login');
  }

  async function handleResolveCode() {
    const err = validateSchoolCode(schoolCode);
    setCodeError(err ?? '');
    if (err) return;

    setResolving(true);
    try {
      const resolved = await authService.resolveSchoolByCode(schoolCode);
      await setSelectedSchool(resolved);
      router.push('/(auth)/login');
    } catch (e) {
      setCodeError(e instanceof Error ? e.message : 'Kode sekolah tidak ditemukan.');
    } finally {
      setResolving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <ThemedText type="hero">Pilih Sekolah</ThemedText>
          <ThemedText type="small" themeColor="textMuted" style={styles.subtitle}>
            Masukkan kode sekolah resmi atau pilih dari daftar tenant aktif di bawah ini.
          </ThemedText>
        </View>

        <Card style={styles.sectionCard}>
          <InputField
            label="Kode Sekolah"
            placeholder="Contoh: SMAN01"
            value={schoolCode}
            autoCapitalize="characters"
            onChangeText={(v) => {
              setSchoolCode(v);
              setCodeError('');
            }}
            error={codeError}
          />
          <GradientButton
            text="Validasi Kode Sekolah"
            icon="search-outline"
            loading={resolving}
            onPress={handleResolveCode}
          />
        </Card>

        <View style={styles.listHeader}>
          <ThemedText type="subtitle">Daftar Sekolah Aktif</ThemedText>
          <Pressable onPress={loadSchools} hitSlop={8}>
            <ThemedText type="linkPrimary">Muat Ulang</ThemedText>
          </Pressable>
        </View>

        {loadingList ? (
          <StateView mode="loading" title="Memuat daftar sekolah..." />
        ) : listError ? (
          <StateView
            mode="error"
            title="Daftar sekolah tidak dapat dimuat"
            description={listError}
            actionLabel="Coba Lagi"
            onAction={loadSchools}
          />
        ) : schools.length === 0 ? (
          <StateView
            mode="empty"
            title="Belum ada sekolah aktif"
            description="Hubungi Operator Developer untuk mendaftarkan tenant sekolah."
          />
        ) : (
          <Card style={styles.sectionCard}>
            <SearchableDropdown
              label="Pilih dari Daftar Sekolah Aktif"
              placeholder="Ketuk untuk memilih sekolah..."
              searchPlaceholder="Cari nama atau kode sekolah..."
              options={schools.map((s) => ({
                value: s.id,
                label: s.name,
                subtitle: `Kode Tenant: ${s.code}`,
                badge: s.code,
              }))}
              value={null}
              onSelect={(id) => {
                const found = schools.find((s) => s.id === id);
                if (found) handleChooseSchool(found);
              }}
              emptyText="Sekolah tidak ditemukan."
            />
          </Card>
        )}

        <Pressable
          onPress={() => router.push({ pathname: '/(auth)/login', params: { mode: 'developer' } })}
          style={styles.devLink}
        >
          <Ionicons name="terminal-outline" size={16} color={theme.textMuted} />
          <ThemedText type="smallBold" themeColor="textMuted" style={styles.devLinkText}>
            Masuk sebagai Operator Developer (Pusat)
          </ThemedText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, paddingBottom: 40 },
  header: { marginBottom: 20 },
  subtitle: { marginTop: 6 },
  sectionCard: { marginBottom: 22 },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  schoolList: { gap: 12 },
  schoolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
  },
  schoolIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  schoolInfo: { flex: 1 },
  codeRow: { marginTop: 6 },
  devLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
    paddingVertical: 12,
  },
  devLinkText: { marginLeft: 8 },
});
