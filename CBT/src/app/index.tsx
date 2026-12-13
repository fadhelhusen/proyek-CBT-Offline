import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function SplashScreen() {
  const theme = useTheme();
  const { isReady, hasOnboarded, session, selectedSchool } = useAuth();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 1200,
      useNativeDriver: false,
    }).start();
  }, [progress]);

  useEffect(() => {
    if (!isReady) return;
    const timer = setTimeout(() => {
      if (session) {
        router.replace(getDashboardRouteForRole(session.activeRole));
      } else if (!hasOnboarded) {
        router.replace('/(auth)/onboarding');
      } else if (selectedSchool) {
        router.replace('/(auth)/login');
      } else {
        router.replace('/(auth)/select-school');
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [isReady, hasOnboarded, session, selectedSchool]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <View style={styles.content}>
        <View style={[styles.logoShadow, { shadowColor: theme.primary }]}>
          <LinearGradient
            colors={[theme.primaryGradientStart, theme.primaryGradientEnd]}
            style={styles.logo}
          >
            <Ionicons name="shield-checkmark" size={42} color={theme.textOnPrimary} />
          </LinearGradient>
        </View>

        <ThemedText type="hero" style={styles.title}>
          EduCBT
        </ThemedText>
        <ThemedText type="small" themeColor="textMuted" style={styles.subtitle}>
          Ujian Offline Terverifikasi • Aman & Jujur
        </ThemedText>

        <View style={[styles.track, { backgroundColor: theme.inputBorder }]}>
          <Animated.View style={[styles.bar, { width: progressWidth }]}>
            <LinearGradient
              colors={[theme.primaryGradientStart, theme.accentCyan]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>

        <ThemedText type="caption" themeColor="textSoft" style={styles.loading}>
          Menyiapkan lingkungan ujian offline...
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center' },
  content: { alignItems: 'center', paddingHorizontal: 28, zIndex: 1 },
  logoShadow: {
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 8,
  },
  logo: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { marginTop: 22 },
  subtitle: { marginTop: 6, textAlign: 'center' },
  track: {
    width: 180,
    height: 6,
    borderRadius: 6,
    marginTop: 36,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: 6 },
  loading: { marginTop: 12 },
});
