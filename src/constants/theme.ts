/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#3B352A',
    background: '#FFFFFF',
    backgroundElement: '#FDF9EC',
    backgroundControl: '#FFFFFF',
    backgroundSelected: '#FBF1CE',
    textSecondary: '#7D7463',
    textSelected: '#5C471D',
    border: '#EAE1C5',
    borderSelected: '#D4B45A',
    primary: '#F3DD8F',
    primaryBorder: '#D4B45A',
    primaryText: '#3D3118',
    link: '#9A7426',
    danger: '#A6523C',
    dangerBackground: '#FDF2EE',
    dangerBorder: '#E5BFB1',
  },
  dark: {
    text: '#F7F4EC',
    background: '#1C1A16',
    backgroundElement: '#26231D',
    backgroundControl: '#312D25',
    backgroundSelected: '#3E3622',
    textSecondary: '#B8B09E',
    textSelected: '#F7E3A1',
    border: '#443E32',
    borderSelected: '#C9A959',
    primary: '#E6CA78',
    primaryBorder: '#E6CA78',
    primaryText: '#262012',
    link: '#E6CA78',
    danger: '#E8917D',
    dangerBackground: '#36231F',
    dangerBorder: '#6E443B',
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
