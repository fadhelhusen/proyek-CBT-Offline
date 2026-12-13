import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type BadgeTone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: keyof typeof Ionicons.glyphMap;
}

const DEFAULT_ICONS: Record<BadgeTone, keyof typeof Ionicons.glyphMap> = {
  neutral: 'ellipse-outline',
  success: 'checkmark-circle',
  info: 'radio-button-on',
  warning: 'alert-circle',
  danger: 'close-circle',
};

export function StatusBadge({ label, tone = 'neutral', icon }: StatusBadgeProps) {
  const theme = useTheme();

  const toneColors: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: theme.neutralTint, fg: theme.neutral },
    success: { bg: theme.successTint, fg: theme.success },
    info: { bg: theme.infoTint, fg: theme.info },
    warning: { bg: theme.warningTint, fg: theme.warning },
    danger: { bg: theme.dangerTint, fg: theme.danger },
  };

  const { bg, fg } = toneColors[tone];

  return (
    <View style={[styles.badge, { backgroundColor: bg }]} accessibilityLabel={`Status: ${label}`}>
      <Ionicons name={icon ?? DEFAULT_ICONS[tone]} size={14} color={fg} style={styles.icon} />
      <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  icon: {
    marginRight: 5,
  },
  text: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    fontWeight: '600',
  },
});
