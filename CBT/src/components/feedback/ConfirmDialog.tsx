import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const theme = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Card style={styles.dialog}>
          <ThemedText type="subtitle">{title}</ThemedText>
          <ThemedText type="default" themeColor="textSecondary" style={styles.message}>
            {message}
          </ThemedText>
          <View style={styles.actions}>
            <View style={styles.btnHalf}>
              <GradientButton
                text={cancelLabel}
                variant="outline"
                onPress={onCancel}
                disabled={loading}
              />
            </View>
            <View style={styles.btnHalf}>
              <GradientButton
                text={confirmLabel}
                variant={danger ? 'danger' : 'primary'}
                onPress={onConfirm}
                loading={loading}
              />
            </View>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialog: {
    maxWidth: 400,
    padding: 22,
  },
  message: {
    marginTop: 10,
    marginBottom: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  btnHalf: {
    flex: 1,
  },
});
