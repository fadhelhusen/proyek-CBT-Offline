import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  validateLoginIdentifier,
  validatePassword,
  validateSchoolCode,
} from '@/domain/validators';
import { useTheme } from '@/hooks/use-theme';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function LoginScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { selectedSchool, loginSchoolAccount, loginDeveloper } = useAuth();

  const [isDeveloperMode, setIsDeveloperMode] = useState(params.mode === 'developer');
  const [schoolCode, setSchoolCode] = useState(selectedSchool?.code ?? '');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState({
    schoolCode: '',
    identifier: '',
    password: '',
  });
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);

  // FR-AUTH-010: Client-side cooldown after repeated login failures
  const [failedCount, setFailedCount] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (selectedSchool?.code && !schoolCode) {
      setSchoolCode(selectedSchool.code);
    }
  }, [selectedSchool, schoolCode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setTimeout(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  async function handleSubmit() {
    if (cooldownSec > 0) return;
    setGeneralError('');

    if (isDeveloperMode) {
      const emailErr = identifier.includes('@') ? '' : 'Masukkan email Operator Developer yang valid.';
      const passErr = validatePassword(password) ?? '';
      setFieldErrors({ schoolCode: '', identifier: emailErr, password: passErr });
      if (emailErr || passErr) return;

      setLoading(true);
      try {
        const ctx = await loginDeveloper({ email: identifier, password });
        router.replace(getDashboardRouteForRole(ctx.activeRole));
      } catch (e) {
        handleFailure(e instanceof Error ? e.message : 'Autentikasi gagal.');
      } finally {
        setLoading(false);
      }
      return;
    }

    const scErr = validateSchoolCode(schoolCode) ?? '';
    const idErr = validateLoginIdentifier(identifier) ?? '';
    const passErr = validatePassword(password) ?? '';
    setFieldErrors({ schoolCode: scErr, identifier: idErr, password: passErr });
    if (scErr || idErr || passErr) return;

    setLoading(true);
    try {
      const ctx = await loginSchoolAccount({
        schoolCode,
        identifier,
        password,
      });
      router.replace(getDashboardRouteForRole(ctx.activeRole));
    } catch (e) {
      handleFailure(
        e instanceof Error
          ? e.message
          : 'Kode sekolah, NISN/username, atau password tidak sesuai.',
      );
    } finally {
      setLoading(false);
    }
  }

  function handleFailure(message: string) {
    setGeneralError(message);
    const nextFail = failedCount + 1;
    setFailedCount(nextFail);
    if (nextFail >= 3) {
      setCooldownSec(Math.min(30, nextFail * 5));
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topActions}>
            <Pressable
              onPress={() => router.replace('/(auth)/select-school')}
              style={styles.backBtn}
              hitSlop={10}
            >
              <Ionicons name="arrow-back" size={20} color={theme.text} />
              <ThemedText type="smallBold" style={styles.backText}>
                Ganti Sekolah
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => {
                setIsDeveloperMode((m) => !m);
                setGeneralError('');
                setFieldErrors({ schoolCode: '', identifier: '', password: '' });
              }}
              hitSlop={8}
            >
              <ThemedText type="linkPrimary">
                {isDeveloperMode ? 'Login Sekolah' : 'Mode Developer'}
              </ThemedText>
            </Pressable>
          </View>

          <View style={styles.heading}>
            <ThemedText type="hero" style={styles.center}>
              {isDeveloperMode ? 'Operator Developer' : 'Masuk EduCBT'}
            </ThemedText>
            <ThemedText type="small" themeColor="textMuted" style={[styles.center, styles.sub]}>
              {isDeveloperMode
                ? 'Masuk ke panel kendali pusat lintas sekolah'
                : selectedSchool
                  ? selectedSchool.name
                  : 'Gunakan akun resmi yang diterbitkan Operator Sekolah'}
            </ThemedText>
            {!isDeveloperMode && selectedSchool && (
              <View style={styles.schoolPill}>
                <StatusBadge label={`Tenant: ${selectedSchool.code}`} tone="info" icon="school" />
              </View>
            )}
          </View>

          <Card style={styles.card}>
            {!isDeveloperMode && (
              <InputField
                label="Kode Sekolah"
                placeholder="Contoh: SMAN01"
                autoCapitalize="characters"
                value={schoolCode}
                onChangeText={(v) => {
                  setSchoolCode(v);
                  setFieldErrors((p) => ({ ...p, schoolCode: '' }));
                }}
                error={fieldErrors.schoolCode}
              />
            )}

            <InputField
              label={isDeveloperMode ? 'Email Developer' : 'NISN (Siswa) atau Username Staff'}
              placeholder={
                isDeveloperMode ? 'dev@educbt.id' : 'Contoh: 0051234567 / GURU001 / OPS001'
              }
              keyboardType={isDeveloperMode ? 'email-address' : 'default'}
              value={identifier}
              onChangeText={(v) => {
                setIdentifier(v);
                setFieldErrors((p) => ({ ...p, identifier: '' }));
              }}
              error={fieldErrors.identifier}
            />

            <InputField
              label="Kata Sandi"
              placeholder="Masukkan kata sandi"
              isPassword
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setFieldErrors((p) => ({ ...p, password: '' }));
              }}
              error={fieldErrors.password}
            />

            {!!generalError && (
              <View style={[styles.errorBox, { backgroundColor: theme.dangerTint }]}>
                <Ionicons name="alert-circle" size={18} color={theme.danger} />
                <ThemedText type="small" themeColor="danger" style={styles.errorText}>
                  {generalError}
                </ThemedText>
              </View>
            )}

            <GradientButton
              text={cooldownSec > 0 ? `Tunggu ${cooldownSec} detik...` : 'Masuk'}
              icon="log-in-outline"
              loading={loading}
              disabled={cooldownSec > 0}
              onPress={handleSubmit}
              style={styles.submitBtn}
            />
          </Card>

          <View style={styles.notice}>
            <Ionicons name="lock-closed-outline" size={15} color={theme.textMuted} />
            <ThemedText type="caption" themeColor="textMuted" style={styles.noticeText}>
              Tidak tersedia pendaftaran publik bebas. Hubungi Operator Sekolah bila akun belum
              aktif atau lupa kata sandi.
            </ThemedText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingBottom: 36 },
  topActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center' },
  backText: { marginLeft: 6 },
  heading: { alignItems: 'center', marginTop: 12, marginBottom: 24 },
  center: { textAlign: 'center' },
  sub: { marginTop: 6 },
  schoolPill: { marginTop: 10 },
  card: { padding: 22 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  errorText: { flex: 1, marginLeft: 8 },
  submitBtn: { marginTop: 4 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 22,
    paddingHorizontal: 8,
  },
  noticeText: { flex: 1, marginLeft: 8 },
});
