import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { router, usePathname } from 'expo-router';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';

const DOUBLE_BACK_EXIT_MS = 2200;

function isRootPathname(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/dashboard' ||
    pathname === '/select-school' ||
    pathname === '/onboarding'
  );
}

/**
 * Global Android hardware/gesture Back handler:
 * 1. Protects active exam rooms from accidental exit.
 * 2. Navigates genuinely back to the exact previous screen whenever history exists.
 * 3. Falls back to the active role's root dashboard if on a non-root page with empty stack.
 * 4. Requires pressing Back twice within 2.2s (with warning toast) before exiting the app.
 */
export function AppBackGuard() {
  const pathname = usePathname();
  const { session } = useAuth();
  const { showToast } = useToast();
  const lastBackPressRef = useRef(0);

  // Reset exit confirmation timer whenever the active route changes
  useEffect(() => {
    lastBackPressRef.current = 0;
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Never exit during active exam room (room.tsx also guards this)
      if (pathname.includes('/exam/') && pathname.endsWith('/room')) {
        return true;
      }

      // 1. Go genuinely back to the true previous screen in navigation stack
      if (router.canGoBack()) {
        router.back();
        return true;
      }

      // 2. If stack is empty but user is on a sub-page, return to role's home/dashboard first
      if (session && !isRootPathname(pathname)) {
        router.replace(getDashboardRouteForRole(session.activeRole));
        return true;
      }

      // 3. On root screen: Double-Back-to-Exit with clear warning toast
      const now = Date.now();
      if (now - lastBackPressRef.current < DOUBLE_BACK_EXIT_MS) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPressRef.current = now;
      showToast({
        tone: 'warning',
        message: 'Tekan tombol kembali sekali lagi untuk keluar dari aplikasi.',
        durationMs: DOUBLE_BACK_EXIT_MS,
      });
      return true;
    });

    return () => sub.remove();
  }, [pathname, session, showToast]);

  return null;
}
