import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import {
  clearNavigationHistory,
  getActiveExamFlow,
  getBackBlockReason,
  popPreviousHistoryEntry,
  recordRouteVisit,
  resolveBackAction,
} from '@/lib/back-navigation';

const DOUBLE_BACK_EXIT_MS = 2200;

function normalizeSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && v.length > 0) {
      out[k] = v;
    } else if (Array.isArray(v) && typeof v[0] === 'string' && v[0].length > 0) {
      out[k] = v[0];
    }
  }
  return out;
}

/**
 * Global Android hardware & gesture Back handler tunggal (mounted setelah <Tabs backBehavior="none">).
 * Menggunakan aturan deterministik dari `resolveBackAction` agar tidak pernah terjadi loop,
 * lompat ke splash/verification, atau salah arah saat kembali dari alur ujian.
 */
export function AppBackGuard() {
  const pathname = usePathname();
  const rawParams = useGlobalSearchParams();
  const { user } = useAuth();

  const lastBackPressRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showFeedback = useCallback((message: string, durationMs = 2000) => {
    if (Platform.OS === 'android') {
      ToastAndroid.show(message, ToastAndroid.SHORT);
    }
    setToastMsg(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, durationMs);
  }, []);

  // Catat kunjungan rute ke stack riwayat & reset timer keluar saat berpindah halaman
  useEffect(() => {
    lastBackPressRef.current = 0;
    const cleanParams = normalizeSearchParams(
      rawParams as Record<string, string | string[] | undefined>,
    );
    recordRouteVisit(pathname, cleanParams);
  }, [pathname, rawParams]);

  // Bersihkan riwayat saat logout atau berganti peran (mis. impersonation Admin)
  useEffect(() => {
    clearNavigationHistory();
  }, [user?.id, user?.role]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const cleanParams = normalizeSearchParams(
        rawParams as Record<string, string | string[] | undefined>,
      );
      const { examId, examTitle } = getActiveExamFlow();
      const prev = popPreviousHistoryEntry(pathname);

      const resolution = resolveBackAction({
        pathname,
        params: cleanParams,
        role: user?.role ?? null,
        blockReason: getBackBlockReason(),
        fallbackExamId: examId,
        fallbackExamTitle: examTitle,
        previousEntry: prev,
      });

      if (resolution.action === 'ignore') {
        return true;
      }

      if (resolution.action === 'block') {
        showFeedback(resolution.reason);
        return true;
      }

      if (resolution.action === 'exit_confirm') {
        const now = Date.now();
        if (now - lastBackPressRef.current < DOUBLE_BACK_EXIT_MS) {
          BackHandler.exitApp();
          return true;
        }
        lastBackPressRef.current = now;
        showFeedback('Tekan tombol kembali sekali lagi untuk keluar aplikasi.', DOUBLE_BACK_EXIT_MS);
        return true;
      }

      const target =
        resolution.params && Object.keys(resolution.params).length > 0
          ? ({ pathname: resolution.pathname, params: resolution.params } as unknown as Href)
          : (resolution.pathname as Href);

      if (resolution.replace) {
        router.replace(target);
      } else {
        router.navigate(target);
      }
      return true;
    });

    return () => sub.remove();
  }, [pathname, rawParams, user, showFeedback]);

  if (!toastMsg) return null;

  return (
    <View style={styles.toastWrap} pointerEvents="none">
      <View style={styles.toastPill}>
        <Text style={styles.toastText}>{toastMsg}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 92,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 8,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
