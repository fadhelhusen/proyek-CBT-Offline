import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/use-theme';

export function ScreenBackground() {
  const theme = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={[theme.background, theme.backgroundGradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.blobTop, { backgroundColor: theme.blobPrimary }]} />
      <View style={[styles.blobMid, { backgroundColor: theme.blobSecondary }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  blobTop: {
    position: 'absolute',
    top: -90,
    left: -70,
    width: 300,
    height: 300,
    borderRadius: 150,
    opacity: 0.45,
  },
  blobMid: {
    position: 'absolute',
    top: 170,
    right: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    opacity: 0.35,
  },
});
