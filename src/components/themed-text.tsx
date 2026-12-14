import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const color = themeColor
    ? theme[themeColor]
    : type === 'link' || type === 'linkPrimary'
      ? theme.primary
      : theme.text;

  return <Text style={[{ color }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
  },
  smallBold: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  default: {
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '400',
  },
  title: {
    fontFamily: Fonts.sans,
    fontSize: 38,
    fontWeight: '500',
    lineHeight: 46,
    letterSpacing: 0.8,
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 26,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  link: {
    fontFamily: Fonts.sans,
    lineHeight: 28,
    fontSize: 14,
    fontWeight: '500',
  },
  linkPrimary: {
    fontFamily: Fonts.sans,
    lineHeight: 28,
    fontSize: 14,
    fontWeight: '500',
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '700' }) ?? '500',
    fontSize: 12,
  },
});
