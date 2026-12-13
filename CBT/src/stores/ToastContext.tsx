import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

interface ActiveToast extends ToastOptions {
  id: number;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (opts: ToastOptions) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_ICON: Record<ToastTone, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle',
  success: 'checkmark-circle',
  warning: 'alert-circle',
  error: 'close-circle',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 16, duration: 160, useNativeDriver: true }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (opts: ToastOptions) => {
      if (timerRef.current) clearTimeout(timerRef.current);

      const next: ActiveToast = {
        id: Date.now(),
        tone: opts.tone ?? 'info',
        durationMs: opts.durationMs ?? (opts.onAction ? 5000 : 3200),
        ...opts,
      };
      setToast(next);

      opacity.setValue(0);
      translateY.setValue(20);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          speed: 20,
          bounciness: 5,
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        hideToast();
      }, next.durationMs);
    },
    [hideToast, opacity, translateY],
  );

  const toneColors: Record<ToastTone, { bg: string; fg: string; border: string }> = {
    info: { bg: theme.surface, fg: theme.info, border: theme.info },
    success: { bg: theme.surface, fg: theme.success, border: theme.success },
    warning: { bg: theme.surface, fg: theme.warning, border: theme.warning },
    error: { bg: theme.surface, fg: theme.danger, border: theme.danger },
  };

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          accessibilityLiveRegion="polite"
          style={[
            styles.wrapper,
            {
              bottom: Math.max(insets.bottom, 16) + 68,
              opacity,
              transform: [{ translateY }],
            },
          ]}
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: toneColors[toast.tone].bg,
                borderColor: toneColors[toast.tone].border,
                shadowColor: theme.shadow,
              },
            ]}
          >
            <Ionicons name={TONE_ICON[toast.tone]} size={20} color={toneColors[toast.tone].fg} />
            <ThemedText type="small" style={styles.msg} numberOfLines={3}>
              {toast.message}
            </ThemedText>
            {toast.actionLabel && toast.onAction && (
              <Pressable
                onPress={async () => {
                  const fn = toast.onAction;
                  hideToast();
                  await fn?.();
                }}
                style={[styles.actionBtn, { backgroundColor: theme.primarySoft }]}
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
              >
                <ThemedText type="caption" themeColor="primary" style={{ fontWeight: '700' }}>
                  {toast.actionLabel}
                </ThemedText>
              </Pressable>
            )}
            <Pressable
              onPress={hideToast}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Tutup notifikasi"
            >
              <Ionicons name="close" size={18} color={theme.textSoft} />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus dipakai di dalam ToastProvider.');
  return ctx;
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    gap: 10,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 10,
  },
  msg: { flex: 1 },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
});
