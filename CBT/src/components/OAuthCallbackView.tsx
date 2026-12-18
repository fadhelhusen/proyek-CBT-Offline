import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { ROLE_HOME } from '@/constants/roles';
import { oauthBoot } from '@/lib/oauth-return';
import { isWeb } from '@/lib/platform';
import { parseOAuthCallbackUrl } from '@/utils/oauthCallback';

export function OAuthCallbackView() {
  const router = useRouter();
  const incomingUrl = Linking.useURL();
  const { user, pendingGoogle, oauthStatus, oauthError, completeOAuthFromUrl } = useAuth();
  const lastProcessedUrlRef = useRef<string | null>(null);

  // Tangani deep-link callback native bila Expo Router mendarat langsung di /auth/callback
  useEffect(() => {
    if (isWeb || !incomingUrl || lastProcessedUrlRef.current === incomingUrl) return;
    const parsed = parseOAuthCallbackUrl(incomingUrl);
    if (parsed.code || parsed.accessToken || parsed.error) {
      lastProcessedUrlRef.current = incomingUrl;
      completeOAuthFromUrl(incomingUrl).catch(() => {});
    }
  }, [incomingUrl, completeOAuthFromUrl]);

  // Berhasil login Google -> langsung ke dashboard sesuai role
  useEffect(() => {
    if (user && oauthStatus === 'success') {
      router.replace(ROLE_HOME[user.role]);
    }
  }, [user, oauthStatus, router]);

  // Akun Google belum terdaftar -> langsung buka form pendaftaran akun Google!
  useEffect(() => {
    if (pendingGoogle && oauthStatus === 'needs_registration') {
      router.replace('/google-register' as Href);
    }
  }, [pendingGoogle, oauthStatus, router]);

  const handleBackToLogin = () => {
    router.replace('/login' as Href);
  };

  const hasIncomingNative = !isWeb && Boolean(incomingUrl);
  const tidakAdaProses =
    oauthStatus === 'idle' && !oauthBoot.isCallback && !hasIncomingNative;

  const hasError = oauthStatus === 'error' || tidakAdaProses;
  const message = tidakAdaProses
    ? 'Belum ada proses masuk yang berjalan. Silakan ulangi dari halaman Masuk.'
    : oauthError ?? 'Akun kamu belum bisa kami verifikasi. Silakan coba lagi.';

  return (
    <View style={styles.container}>
      {hasError ? (
        <>
          <Text style={styles.errorIcon}>!</Text>
          <Text style={styles.title}>Belum Berhasil Masuk</Text>
          <Text style={styles.message}>{message}</Text>
          <Pressable style={styles.button} onPress={handleBackToLogin}>
            <Text style={styles.buttonText}>Kembali ke Halaman Masuk</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color="#2575FC" />
          <Text style={styles.title}>Sebentar ya...</Text>
          <Text style={styles.message}>
            Kami sedang menyiapkan akun Google kamu.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  errorIcon: {
    width: 54,
    height: 54,
    lineHeight: 54,
    textAlign: 'center',
    borderRadius: 27,
    backgroundColor: '#FEE2E2',
    color: '#DC2626',
    fontSize: 30,
    fontWeight: '700',
    overflow: 'hidden',
  },
  title: {
    marginTop: 20,
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  message: {
    marginTop: 10,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 360,
  },
  button: {
    marginTop: 24,
    backgroundColor: '#2575FC',
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
