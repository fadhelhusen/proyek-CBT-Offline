import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

interface StateViewProps {
  mode: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function StateView({
  mode,
  title,
  description,
  actionLabel,
  onAction,
}: StateViewProps) {
  const theme = useTheme();

  const iconConfig: Record<
    Exclude<StateViewProps['mode'], 'loading'>,
    { name: keyof typeof Ionicons.glyphMap; color: string; bg: string }
  > = {
    empty: { name: 'folder-open-outline', color: theme.primary, bg: theme.primarySoft },
    error: { name: 'warning-outline', color: theme.danger, bg: theme.dangerTint },
    offline: { name: 'cloud-offline-outline', color: theme.warning, bg: theme.warningTint },
  };

  return (
    <Card style={styles.card}>
      {mode === 'loading' ? (
        <ActivityIndicator size="large" color={theme.primary} style={styles.loader} />
      ) : (
        <View style={[styles.iconWrap, { backgroundColor: iconConfig[mode].bg }]}>
          <Ionicons name={iconConfig[mode].name} size={28} color={iconConfig[mode].color} />
        </View>
      )}
      <ThemedText type="subtitle" style={styles.title}>
        {title}
      </ThemedText>
      {!!description && (
        <ThemedText type="small" themeColor="textMuted" style={styles.desc}>
          {description}
        </ThemedText>
      )}
      {!!actionLabel && !!onAction && (
        <View style={styles.actionWrap}>
          <GradientButton text={actionLabel} onPress={onAction} variant={mode === 'error' ? 'danger' : 'primary'} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  loader: {
    marginBottom: 14,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    textAlign: 'center',
  },
  desc: {
    textAlign: 'center',
    marginTop: 6,
  },
  actionWrap: {
    width: '100%',
    marginTop: 18,
  },
});
