import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';

export function AdminImpersonationBanner() {
  const { isImpersonating, user, exitImpersonation } = useAuth();

  if (!isImpersonating || !user) return null;

  const roleLabel =
    user.role === 'guru' ? 'Guru' : user.role === 'admin' ? 'Admin' : 'Siswa';

  const handleReturn = () => {
    exitImpersonation();
    router.replace('/dashboard-admin' as Href);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeWrap}>
      <View style={styles.bar}>
        <View style={styles.left}>
          <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
          <Text style={styles.text} numberOfLines={1}>
            Login as {user.nama} ({roleLabel} • {user.username})
          </Text>
        </View>
        <Pressable onPress={handleReturn} style={styles.btn} hitSlop={8}>
          <Ionicons name="return-up-back" size={14} color="#0F172A" />
          <Text style={styles.btnText}>Kembali ke Admin</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeWrap: {
    backgroundColor: '#1E3A8A',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  btnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F172A',
  },
});
