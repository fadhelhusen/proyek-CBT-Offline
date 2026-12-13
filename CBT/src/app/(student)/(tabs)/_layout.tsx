import { useCallback, useState } from 'react';
import { router, Tabs, useFocusEffect } from 'expo-router';
import { BottomNav, type NavKey } from '@/components/bottom-nav';
import { examLocalRepository } from '@/data/local/examLocalRepository';

const ROUTE_TO_KEY: Record<string, NavKey> = {
  index: 'home',
  exams: 'ujian',
  tasks: 'tugas',
  profile: 'profil',
};

const KEY_TO_PATH: Record<NavKey, '/(student)/(tabs)' | '/(student)/(tabs)/exams' | '/(student)/(tabs)/tasks' | '/(student)/(tabs)/profile'> = {
  home: '/(student)/(tabs)',
  ujian: '/(student)/(tabs)/exams',
  tugas: '/(student)/(tabs)/tasks',
  profil: '/(student)/(tabs)/profile',
};

export default function StudentTabsLayout() {
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      examLocalRepository.listAllAttempts().then((attempts) => {
        const count = attempts.filter(
          (a) =>
            (a.status === 'COMPLETED_LOCAL' || a.status === 'SYNC_FAILED') &&
            a.sync_status !== 'SENT',
        ).length;
        setPendingSyncCount(count);
      });
    }, []),
  );

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{ headerShown: false }}
      tabBar={({ state }) => {
        const currentRoute = state.routes[state.index]?.name ?? 'index';
        const activeKey = ROUTE_TO_KEY[currentRoute] ?? 'home';
        return (
          <BottomNav
            active={activeKey}
            badgeCount={pendingSyncCount}
            onChange={(key) => {
              router.navigate(KEY_TO_PATH[key]);
            }}
          />
        );
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="exams" options={{ title: 'Ujian' }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tugas' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil' }} />
    </Tabs>
  );
}
