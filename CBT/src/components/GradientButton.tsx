import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface GradientButtonProps {
  text: string;
  onPress: () => void;
  colors?: readonly [string, string, ...string[]];
  style?: ViewStyle;
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: 'primary' | 'danger' | 'outline';
  accessibilityHint?: string;
}

export function GradientButton({
  text,
  onPress,
  colors,
  style,
  disabled = false,
  loading = false,
  icon,
  variant = 'primary',
  accessibilityHint,
}: GradientButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  function handlePress() {
    if (isDisabled) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress();
  }

  if (variant === 'outline') {
    return (
      <Pressable
        onPress={handlePress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        style={({ pressed }) => [
          styles.outlineButton,
          {
            borderColor: theme.primary,
            backgroundColor: theme.surface,
            opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
            transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
          },
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={theme.primary} size="small" />
        ) : (
          <>
            {icon && <Ionicons name={icon} size={18} color={theme.primary} style={styles.icon} />}
            <Text style={[styles.text, { color: theme.primary }]}>{text}</Text>
          </>
        )}
      </Pressable>
    );
  }

  const resolvedColors: readonly [string, string, ...string[]] =
    colors ??
    (variant === 'danger'
      ? ['#DC2626', '#EF4444']
      : [theme.primaryGradientStart, theme.primaryGradientEnd]);

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          shadowColor: variant === 'danger' ? theme.danger : theme.primary,
          opacity: isDisabled ? 0.55 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
        style,
      ]}
    >
      <LinearGradient
        colors={resolvedColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.gradient}
      >
        {loading ? (
          <ActivityIndicator color={theme.textOnPrimary} size="small" />
        ) : (
          <>
            {icon && (
              <Ionicons name={icon} size={18} color={theme.textOnPrimary} style={styles.icon} />
            )}
            <Text style={[styles.text, { color: theme.textOnPrimary }]}>{text}</Text>
          </>
        )}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: '100%',
    borderRadius: Radius.md,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  outlineButton: {
    width: '100%',
    minHeight: TouchTarget.minHeight + 2,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  gradient: {
    minHeight: TouchTarget.minHeight + 4,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  icon: {
    marginRight: 8,
  },
  text: {
    fontFamily: Fonts.semibold,
    fontWeight: '700',
    fontSize: 15,
  },
});
