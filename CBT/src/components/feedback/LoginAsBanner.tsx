import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export function LoginAsBanner() {
  const theme = useTheme();
  const { isImpersonating, session, originalSession, exitLoginAs } = useAuth();

  if (!isImpersonating || !session || !originalSession) return null;

  async function handleExit() {
    const restored = await exitLoginAs();
    if (restored) {
      router.replace(getDashboardRouteForRole(restored.activeRole));
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: theme.warning }}>
      <View style={styles.bar}>
        <Ionicons name="swap-horizontal" size={16} color="#FFFFFF" />
        <ThemedText type="caption" style={styles.text} numberOfLines={1}>
          Login As: {session.profile.full_name} ({session.activeRole.toUpperCase()})
        </ThemedText>
        <Pressable onPress={handleExit} style={styles.exitBtn}>
          <ThemedText type="caption" style={styles.exitText}>
            Exit
          </ThemedText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  exitBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  exitText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
