/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#333738',
    background: '#F4F3F0',
    backgroundElement: '#E9E9E9',
    backgroundControl: '#FAF9F7',
    backgroundSelected: '#E7EADF',
    textSecondary: '#6B6D6A',
    textSelected: '#45492F',
    border: '#D4CFC7',
    borderSelected: '#949871',
    primary: '#637C84',
    primaryText: '#FAF9F7',
    danger: '#9A5444',
    dangerBackground: '#F4EAE6',
    dangerBorder: '#D1B09C',
  },
  dark: {
    text: '#ECEBE8',
    background: '#1D1E1D',
    backgroundElement: '#272826',
    backgroundControl: '#313330',
    backgroundSelected: '#33372A',
    textSecondary: '#A8AAA3',
    textSelected: '#D7DBC4',
    border: '#444641',
    borderSelected: '#949871',
    primary: '#739099',
    primaryText: '#FAF9F7',
    danger: '#D98C78',
    dangerBackground: '#342521',
    dangerBorder: '#6B493E',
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
