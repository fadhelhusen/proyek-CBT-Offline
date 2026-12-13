import { Platform, StyleSheet, Text, type TextProps } from 'react-native';
import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?:
    | 'default'
    | 'hero'
    | 'title'
    | 'subtitle'
    | 'question'
    | 'small'
    | 'smallBold'
    | 'caption'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({
  style,
  type = 'default',
  themeColor,
  ...rest
}: ThemedTextProps) {
  const theme = useTheme();
  const color =
    type === 'linkPrimary'
      ? theme.primary
      : theme[themeColor ?? (type === 'caption' ? 'textMuted' : 'text')];

  return <Text style={[{ color }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  hero: {
    fontFamily: Fonts.bold,
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '700',
  },
  subtitle: {
    fontFamily: Fonts.semibold,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
  },
  question: {
    fontFamily: Fonts.medium,
    fontSize: 17, // Minimum 16sp per FR-ROOM-002
    lineHeight: 26,
    fontWeight: '500',
  },
  default: {
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  },
  small: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
  },
  smallBold: {
    fontFamily: Fonts.semibold,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  caption: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },
  link: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    lineHeight: 22,
  },
  linkPrimary: {
    fontFamily: Fonts.semibold,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '600',
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '700', default: '500' }),
    fontSize: 12,
    lineHeight: 18,
  },
});
