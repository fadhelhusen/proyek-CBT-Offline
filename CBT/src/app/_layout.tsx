import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Tabs, usePathname, useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { AdminImpersonationBanner } from '@/components/AdminImpersonationBanner';
import { AppBackGuard } from '@/components/AppBackGuard';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { BottomNav, getNavItemsForRole } from '@/components/bottom-nav';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { initLocalDatabase } from '@/database/sqlite';
import { debugLog } from '@/lib/debug';
import { currentUrl } from '@/lib/platform';

debugLog('BOOT ' + currentUrl());

function RouteLogger() {
  const pathname = usePathname();

  useEffect(() => {
    debugLog('RUTE -> ' + pathname);
  }, [pathname]);

  useEffect(() => {
    initLocalDatabase().catch(() => {});
  }, []);

  return null;
}

type TabBarFn = NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>;
type TabBarProps = Parameters<TabBarFn>[0];

function TabBar({ state }: TabBarProps) {
  const router = useRouter();
  const { user } = useAuth();
  const currentRoute = state.routes[state.index]?.name;
  const items = getNavItemsForRole(user?.role);
  const current = items.find((i) => i.route === currentRoute);

  if (!current || !user) return null;

  return (
    <BottomNav
      items={items}
      active={current.key}
      onChange={(key) => {
        const item = items.find((i) => i.key === key);
        if (!item) return;

        router.navigate(`/${item.route}` as Href);
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <RouteLogger />
        <View style={{ flex: 1 }}>
          <AdminImpersonationBanner />
          <Tabs
            tabBar={(props) => <TabBar {...props} />}
            screenOptions={{ headerShown: false }}
            backBehavior="none"
          >
        {/* Alur masuk */}
        <Tabs.Screen name="index" />
        <Tabs.Screen name="splash" />
        <Tabs.Screen name="login" />
        <Tabs.Screen name="google-register" options={{ href: null }} />
        <Tabs.Screen name="verification" />
        <Tabs.Screen name="login-error" />

        {/* Callback Google OAuth */}
        <Tabs.Screen name="auth/callback" options={{ href: null }} />

        {/* 4 Menu Utama Siswa: Home, Ujian, Tugas, Profil */}
        <Tabs.Screen name="home-dashboard" />
        <Tabs.Screen name="ujian-list" />
        <Tabs.Screen name="tugas" />
        <Tabs.Screen name="profile" />

        {/* Alur Ujian Offline Siswa */}
        <Tabs.Screen name="detail-ujian" options={{ href: null }} />
        <Tabs.Screen name="exam-readiness" options={{ href: null }} />
        <Tabs.Screen name="token-ujian" options={{ href: null }} />
        <Tabs.Screen name="exam-room" options={{ href: null }} />
        <Tabs.Screen name="exam-completed" options={{ href: null }} />
        <Tabs.Screen name="exam-lock-timeline" options={{ href: null }} />

        {/* Dashboard & Fitur Guru / Pengawas */}
        <Tabs.Screen name="dashboard-guru" options={{ href: null }} />
        <Tabs.Screen name="verifikasi-wajah" options={{ href: null }} />
        <Tabs.Screen name="bank-soal" options={{ href: null }} />
        <Tabs.Screen name="kelola-ujian-guru" options={{ href: null }} />
        <Tabs.Screen name="pengawasan" options={{ href: null }} />
        <Tabs.Screen name="rekap-nilai" options={{ href: null }} />

        {/* Dashboard & Fitur Admin */}
        <Tabs.Screen name="dashboard-admin" options={{ href: null }} />
        <Tabs.Screen name="kelola-akun" options={{ href: null }} />
        <Tabs.Screen name="persetujuan-akun" options={{ href: null }} />
        <Tabs.Screen name="kelola-ujian" options={{ href: null }} />
        <Tabs.Screen name="kelas-mapel" options={{ href: null }} />
        <Tabs.Screen name="token-kunci" options={{ href: null }} />
        <Tabs.Screen name="sinkronisasi" options={{ href: null }} />
        <Tabs.Screen name="laporan" options={{ href: null }} />

        {/* Legacy / non-tab routes */}
        <Tabs.Screen name="statistik" options={{ href: null }} />
        <Tabs.Screen name="explore" options={{ href: null }} />
        </Tabs>
      </View>
      <AppBackGuard />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
