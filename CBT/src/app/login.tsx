import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import type { Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { useAuth } from '@/context/auth-context';
import { ROLE_HOME } from '@/constants/roles';
import { debugLog } from '@/lib/debug';

export default function LoginScreen() {
  const [nisn, setNisn] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({
    nisn: '',
    password: '',
  });

  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [googleHint, setGoogleHint] = useState('');

  const { loginWithGoogle, user, pendingGoogle } = useAuth();

  // Warm up browser Chrome Custom Tabs saat layar login terbuka agar OAuth Google terbuka cepat
  useEffect(() => {
    if (Platform.OS !== 'web') {
      Promise.resolve(WebBrowser.warmUpAsync?.()).catch(() => {});
      return () => {
        Promise.resolve(WebBrowser.coolDownAsync?.()).catch(() => {});
      };
    }
  }, []);

  // Jika sesi sudah aktif: arahkan ke dashboard sesuai peran atau form pendaftaran siswa
  useEffect(() => {
    if (user) {
      router.replace(ROLE_HOME[user.role]);
    } else if (!user && pendingGoogle) {
      router.replace('/google-register' as Href);
    }
  }, [user, pendingGoogle]);

  // Login siswa menggunakan NISN/username dan password.
  function handleLogin() {
    const nextErrors = {
      nisn: nisn.trim() ? '' : 'NISN wajib diisi.',
      password: password ? '' : 'Password wajib diisi.',
    };

    setErrors(nextErrors);

    if (nextErrors.nisn || nextErrors.password) return;

    router.push({
      pathname: '/verification',
      params: {
        nisn: nisn.trim(),
        password,
      },
    });
  }

  // Login / Daftar dengan Google (cepat tanpa jeda 4 detik, langsung buka form daftar bila akun baru)
  async function handleGoogleLogin() {
    if (googleLoading) return;

    debugLog('KLIK tombol Google');

    setGoogleLoading(true);
    setGoogleError('');
    setGoogleHint('');

    try {
      const outcome = await loginWithGoogle();
      if (outcome.status === 'success') {
        router.replace(ROLE_HOME[outcome.user.role]);
      } else if (outcome.status === 'needs_registration') {
        router.replace('/google-register' as Href);
      } else if (outcome.status === 'cancelled') {
        setGoogleHint(
          'Proses masuk dengan Google belum selesai. Kamu bisa coba klik tombol Google lagi kapan saja.',
        );
      }
    } catch (error) {
      console.error('GOOGLE LOGIN ERROR:', error);

      setGoogleError(
        error instanceof Error
          ? error.message
          : 'Login Google gagal. Silakan coba lagi.',
      );
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />

      <View style={StyleSheet.absoluteFill}>
        <View style={styles.bgLight} />
        <View style={styles.blob1} />
        <View style={styles.blob2} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heading}>
            <Text style={styles.title}>Selamat Datang</Text>

            <Text style={styles.subtitle}>
              Masuk menggunakan akun{'\n'}kamu
            </Text>
          </View>

          <Card style={styles.cardPadding}>
            <InputField
              label="NISN / Username"
              placeholder="Masukkan NISN atau username"
              keyboardType="default"
              value={nisn}
              onChangeText={(val) => {
                setNisn(val);
                setErrors((prev) => ({
                  ...prev,
                  nisn: '',
                }));
              }}
              error={errors.nisn}
            />

            <InputField
              label="Password"
              placeholder="Masukkan password"
              isPassword
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                setErrors((prev) => ({
                  ...prev,
                  password: '',
                }));
              }}
              error={errors.password}
            />

            <Pressable style={styles.helpButton}>
              <Text style={styles.helpText}>
                Lupa password? Hubungi operator
              </Text>
            </Pressable>

            <GradientButton
              text="Masuk"
              onPress={handleLogin}
            />

            {/* Pembatas login */}
            <View style={styles.dividerContainer}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>ATAU</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Tombol login Google */}
            <Pressable
              style={[
                styles.googleButton,
                googleLoading && styles.googleButtonDisabled,
              ]}
              onPress={handleGoogleLogin}
              disabled={googleLoading}
            >
              {googleLoading ? (
                <ActivityIndicator
                  size="small"
                  color="#192F53"
                />
              ) : (
                <>
                  <Text style={styles.googleIcon}>G</Text>
                  <Text style={styles.googleButtonText}>
                    Masuk dengan Google
                  </Text>
                </>
              )}
            </Pressable>

            {googleError ? (
              <Text style={styles.googleError}>
                {googleError}
              </Text>
            ) : null}

            {googleHint ? (
              <Text style={styles.googleHint}>
                {googleHint}
              </Text>
            ) : null}

            <Text style={styles.googleInfo}>
              Masuk dengan akun Google yang tertaut, atau daftar akun siswa baru
            </Text>
          </Card>

          <Pressable
            style={styles.registerButton}
            onPress={handleGoogleLogin}
            disabled={googleLoading}
          >
            <Text style={styles.registerText}>
              Siswa baru atau mau tautkan akun?{' '}
              <Text style={styles.registerLink}>Lanjutkan dengan Google</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    zIndex: 1,
  },

  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },

  bgLight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#F8FAFC',
  },

  blob1: {
    position: 'absolute',
    top: -50,
    left: -100,
    width: 350,
    height: 350,
    borderRadius: 175,
    backgroundColor: '#DDEBFF',
    opacity: 0.6,
  },

  blob2: {
    position: 'absolute',
    top: 200,
    right: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: '#E5F2FF',
    opacity: 0.6,
  },

  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 40,
  },

  heading: {
    alignItems: 'center',
    marginBottom: 32,
  },

  title: {
    fontFamily: 'Inter_700Bold',
    fontWeight: 'bold',
    fontSize: 26,
    color: '#0F172A',
    textAlign: 'center',
  },

  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },

  cardPadding: {
    padding: 24,
  },

  helpButton: {
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 24,
  },

  helpText: {
    fontFamily: 'Inter_500Medium',
    fontWeight: '600',
    fontSize: 12,
    color: '#2575FC',
  },

  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 22,
  },

  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },

  dividerText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: '#94A3B8',
    marginHorizontal: 14,
  },

  googleButton: {
    height: 48,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },

  googleButtonDisabled: {
    opacity: 0.6,
  },

  googleIcon: {
    fontSize: 19,
    fontWeight: '700',
    color: '#4285F4',
  },

  googleButtonText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '600',
    color: '#192F53',
  },

  googleError: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    color: '#DC2626',
  },

  googleHint: {
    marginTop: 10,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    color: '#B45309',
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 10,
  },

  googleInfo: {
    marginTop: 12,
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },

  registerButton: {
    alignItems: 'center',
    marginTop: 32,
  },

  registerText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#64748B',
  },

  registerLink: {
    fontWeight: '700',
    color: '#2575FC',
  },
});