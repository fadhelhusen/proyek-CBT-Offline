/**
 * EduCBT Design System — Single source of truth for colors, typography, spacing, radius, and status tokens.
 * Supports Light & Dark themes and complies with SRS Section 13 (UI/UX & Accessibility).
 */

import '@/global.css';
import { Platform } from 'react-native';

export const Colors = {
  light: {
    // Base surfaces
    background: '#F8FBFF',
    backgroundGradientEnd: '#EAF2FF',
    backgroundElement: '#F0F4FA',
    backgroundSelected: '#E0EBFF',
    surface: '#FFFFFF',
    surfaceGlass: 'rgba(255, 255, 255, 0.92)',
    surfaceBorder: 'rgba(226, 232, 240, 0.9)',
    surfaceGlassBorder: 'rgba(255, 255, 255, 0.95)',

    // Ink & Typography
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    textSoft: '#94A3B8',
    textOnPrimary: '#FFFFFF',

    // Brand Primary
    primary: '#2575FC',
    primaryStrong: '#0F6BFF',
    primarySoft: '#EAF2FF',
    primaryGradientStart: '#2575FC',
    primaryGradientEnd: '#4A90E2',
    accentCyan: '#51D7F5',

    // Status Semantic Tokens (always paired with icon + label in UI)
    success: '#15803D',
    successTint: '#DCFCE7',
    warning: '#B45309',
    warningTint: '#FEF3C7',
    danger: '#DC2626',
    dangerTint: '#FEE2E2',
    info: '#1D4ED8',
    infoTint: '#DBEAFE',
    neutral: '#475569',
    neutralTint: '#F1F5F9',

    // Ambient Blobs
    blobPrimary: '#DDEBFF',
    blobSecondary: '#E5F2FF',
    blobGlowA: '#60A5FA',
    blobGlowB: '#67E8F9',

    // Controls
    inputBg: '#F8FAFC',
    inputBorder: '#E2E8F0',
    shadow: '#0D1F47',
    overlay: 'rgba(15, 23, 42, 0.55)',
    tabInactive: '#94A3B8',
  },
  dark: {
    background: '#0B1120',
    backgroundGradientEnd: '#0F172A',
    backgroundElement: '#1E293B',
    backgroundSelected: '#1D3354',
    surface: '#111C30',
    surfaceGlass: 'rgba(17, 28, 48, 0.92)',
    surfaceBorder: 'rgba(51, 65, 85, 0.85)',
    surfaceGlassBorder: 'rgba(71, 85, 105, 0.65)',

    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    textSoft: '#64748B',
    textOnPrimary: '#FFFFFF',

    primary: '#3B82F6',
    primaryStrong: '#60A5FA',
    primarySoft: '#172554',
    primaryGradientStart: '#2563EB',
    primaryGradientEnd: '#38BDF8',
    accentCyan: '#38BDF8',

    success: '#4ADE80',
    successTint: '#14532D',
    warning: '#FBBF24',
    warningTint: '#451A03',
    danger: '#F87171',
    dangerTint: '#450A0A',
    info: '#60A5FA',
    infoTint: '#1E3A8A',
    neutral: '#CBD5E1',
    neutralTint: '#1E293B',

    blobPrimary: '#1E3A8A',
    blobSecondary: '#0E7490',
    blobGlowA: '#2563EB',
    blobGlowB: '#06B6D4',

    inputBg: '#1E293B',
    inputBorder: '#334155',
    shadow: '#000000',
    overlay: 'rgba(2, 6, 23, 0.78)',
    tabInactive: '#64748B',
  },
} as const;

export type ThemePalette = typeof Colors.light | typeof Colors.dark;
export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
    mono: 'monospace',
  },
  web: {
    sans: 'Inter, system-ui, -apple-system, sans-serif',
    medium: 'Inter, system-ui, -apple-system, sans-serif',
    semibold: 'Inter, system-ui, -apple-system, sans-serif',
    bold: 'Inter, system-ui, -apple-system, sans-serif',
    mono: 'ui-monospace, monospace',
  },
})!;

export const Typography = {
  hero: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const },
  subtitle: { fontSize: 18, lineHeight: 26, fontWeight: '600' as const },
  questionBody: { fontSize: 17, lineHeight: 26, fontWeight: '500' as const }, // >= 16sp per FR-ROOM-002
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  xs: 8,
  sm: 12,
  three: 16,
  md: 16,
  lg: 20,
  four: 24,
  xl: 24,
  five: 32,
  six: 48,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

export const TouchTarget = {
  minHeight: 48, // Android accessibility guideline (44-48dp)
} as const;

export const BottomTabInset = Platform.select({ ios: 96, android: 96 }) ?? 96;
export const MaxContentWidth = 800;
