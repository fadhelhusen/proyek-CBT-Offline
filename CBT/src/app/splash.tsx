import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  StatusBar,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { ROLE_HOME } from '@/constants/roles';
import { debugLog } from '@/lib/debug';
import { currentUrl } from '@/lib/platform';

export default function SplashScreenPage() {
  const [progress] = useState(() => new Animated.Value(0));
  const { user, pendingGoogle, initializing } = useAuth();

  // Animasi progress bar.
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 2500,
      useNativeDriver: false,
    });

    animation.start();

    return () => {
      animation.stop();
    };
  }, [progress]);

  // [DEBUG-SEMENTARA] hapus setelah masalah ketemu
  useEffect(() => {
    debugLog('SPLASH tampil di ' + currentUrl());
  }, []);

  // Setelah pemulihan sesi selesai: jika sudah login arahkan ke
  // dashboard sesuai peran, jika belum arahkan ke login.
  // Hanya sekali, karena <Tabs> tidak melepas layar splash dari memori.
  const sudahPindah = useRef(false);

  useEffect(() => {
    if (initializing || sudahPindah.current) return;

    const timer = setTimeout(() => {
      sudahPindah.current = true;
      const target: Href = user
        ? ROLE_HOME[user.role]
        : pendingGoogle
          ? ('/google-register' as Href)
          : ('/login' as Href);
      debugLog('SPLASH pindah ke ' + String(target));
      router.replace(target);
    }, 1800);

    return () => clearTimeout(timer);
  }, [initializing, user, pendingGoogle]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={StyleSheet.absoluteFill}>
        <View style={styles.bgLight} />
        <View style={styles.blob1} />
        <View style={styles.blob2} />
      </View>

      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <Image
            source={require('../../assets/images/splash-icon.png')}
            style={styles.logoImage}
            resizeMode="contain"
            accessibilityLabel="Logo EduCBT"
          />
        </View>

        <Text style={styles.subtitle}>
          Ujian Aman, Hasil Nyaman
        </Text>

        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressBar,
              { width: progressWidth },
            ]}
          >
            <LinearGradient
              colors={['#5B3CC4', '#2EC4B6']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            />
          </Animated.View>
        </View>

        <Text style={styles.loadingText}>
          Menyiapkan ruang ujianmu...
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  bgLight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
  },
  blob1: {
    position: 'absolute',
    top: -100,
    left: -50,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: '#EDE9FE',
    opacity: 0.65,
  },
  blob2: {
    position: 'absolute',
    top: 150,
    right: -100,
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: '#CCFBF1',
    opacity: 0.65,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 1,
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 210,
    height: 210,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#64748B',
    marginTop: 8,
  },
  progressTrack: {
    width: 160,
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    marginTop: 40,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 10,
    overflow: 'hidden',
  },
  loadingText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 12,
  },
});