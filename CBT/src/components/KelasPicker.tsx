import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VALID_KELAS, type ValidKelas } from '@/constants/kelas';
import { COLORS } from '@/components/DashboardParts';

interface KelasPickerProps {
  label?: string;
  value: string;
  onChange: (kelas: ValidKelas) => void;
  error?: string;
  compact?: boolean;
}

export function KelasPicker({
  label = 'Kelas',
  value,
  onChange,
  error,
  compact = false,
}: KelasPickerProps) {
  const selected = value.trim();

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {label ? <Text style={[styles.label, compact && styles.labelCompact]}>{label}</Text> : null}
      <View style={styles.row}>
        {VALID_KELAS.map((k) => {
          const active = selected === k;
          return (
            <Pressable
              key={k}
              onPress={() => onChange(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.pill,
                compact && styles.pillCompact,
                active && styles.pillActive,
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  compact && styles.pillTextCompact,
                  active && styles.pillTextActive,
                ]}
              >
                Kelas {k}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  wrapCompact: { marginBottom: 0 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  labelCompact: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillCompact: {
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
  },
  pillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  pillTextCompact: {
    fontSize: 12,
  },
  pillTextActive: {
    color: COLORS.primary,
  },
  error: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.red,
    marginTop: 6,
  },
});
