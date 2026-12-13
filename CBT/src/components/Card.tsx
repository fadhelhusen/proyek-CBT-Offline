import React from 'react';
import { View, StyleSheet, ViewProps } from 'react-native';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface CardProps extends ViewProps {
  children: React.ReactNode;
  variant?: 'default' | 'glass' | 'flat';
}

export function Card({ children, style, variant = 'default', ...props }: CardProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: variant === 'glass' ? theme.surfaceGlass : theme.surface,
          borderColor: variant === 'glass' ? theme.surfaceGlassBorder : theme.surfaceBorder,
          shadowColor: theme.shadow,
        },
        variant === 'flat' && styles.flat,
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: 18,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 4,
    zIndex: 1,
  },
  flat: {
    shadowOpacity: 0,
    elevation: 0,
  },
});
