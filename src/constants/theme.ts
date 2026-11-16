/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#11181C',
    background: '#FFFFFF',
    backgroundElement: '#F3F4F7',
    backgroundControl: '#FFFFFF',
    backgroundSelected: '#DCEBFF',
    textSecondary: '#5A6069',
    textSelected: '#0B5CAB',
    border: '#D5DAE2',
    borderSelected: '#208AEF',
    primary: '#1A73E8',
    primaryText: '#FFFFFF',
    danger: '#D93025',
    dangerBackground: '#FFF2F1',
    dangerBorder: '#F5C2C0',
  },
  dark: {
    text: '#ECEDEE',
    background: '#0F1115',
    backgroundElement: '#1A1D24',
    backgroundControl: '#252932',
    backgroundSelected: '#1E3A5F',
    textSecondary: '#9BA1A8',
    textSelected: '#99CAFF',
    border: '#363B47',
    borderSelected: '#4DA3FF',
    primary: '#3B82F6',
    primaryText: '#FFFFFF',
    danger: '#F87171',
    dangerBackground: '#2D1618',
    dangerBorder: '#5C262A',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80, web: 80 }) ?? 0;
export const MaxContentWidth = 800;
