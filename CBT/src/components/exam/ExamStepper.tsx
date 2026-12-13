import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export type ExamFlowStep = 1 | 2 | 3 | 4 | 5;

const STEPS: Array<{ step: ExamFlowStep; label: string }> = [
  { step: 1, label: 'Paket' },
  { step: 2, label: 'Offline' },
  { step: 3, label: 'Token' },
  { step: 4, label: 'Ujian' },
  { step: 5, label: 'Sync' },
];

/**
 * Don Norman (Conceptual Model) + Ben Shneiderman (Closure & Reduce Memory Load):
 * Gives students a clear mental map of where they are in the offline CBT flow.
 */
export function ExamStepper({ currentStep }: { currentStep: ExamFlowStep }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
      ]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: 5, now: currentStep }}
      accessibilityLabel={`Tahap ujian ${currentStep} dari 5`}
    >
      {STEPS.map((item, idx) => {
        const done = item.step < currentStep;
        const active = item.step === currentStep;
        const dotBg = done
          ? theme.success
          : active
            ? theme.primary
            : theme.backgroundElement;
        const dotFg = done || active ? '#FFFFFF' : theme.textMuted;

        return (
          <React.Fragment key={item.step}>
            <View style={styles.stepCol}>
              <View style={[styles.dot, { backgroundColor: dotBg }]}>
                {done ? (
                  <Ionicons name="checkmark" size={13} color={dotFg} />
                ) : (
                  <ThemedText type="caption" style={{ color: dotFg, fontWeight: '700', fontSize: 11 }}>
                    {item.step}
                  </ThemedText>
                )}
              </View>
              <ThemedText
                type="caption"
                style={{
                  marginTop: 4,
                  fontSize: 10,
                  fontWeight: active ? '700' : '500',
                  color: active ? theme.primary : done ? theme.success : theme.textMuted,
                }}
                numberOfLines={1}
              >
                {item.label}
              </ThemedText>
            </View>
            {idx < STEPS.length - 1 && (
              <View
                style={[
                  styles.line,
                  { backgroundColor: done ? theme.success : theme.inputBorder },
                ]}
              />
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  stepCol: { alignItems: 'center', minWidth: 44 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    flex: 1,
    height: 2,
    marginBottom: 14,
    marginHorizontal: 2,
  },
});
