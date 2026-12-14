/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#2B2926',
    background: '#F5F2EB',
    backgroundElement: '#EDE9DF',
    backgroundControl: '#FCFBF8',
    backgroundSelected: '#F3E6E8',
    textSecondary: '#706A61',
    textSelected: '#7F0019',
    border: '#D8D2C5',
    borderSelected: '#8C2D3B',
    primary: '#7F0019',
    primaryText: '#FCFBF8',
    danger: '#A63A3A',
    dangerBackground: '#F7ECEB',
    dangerBorder: '#DFC0BD',
  },
  dark: {
    text: '#EDE9E0',
    background: '#1B1917',
    backgroundElement: '#24211E',
    backgroundControl: '#2F2B27',
    backgroundSelected: '#3C272A',
    textSecondary: '#A8A196',
    textSelected: '#F2C4CA',
    border: '#413B34',
    borderSelected: '#B85A67',
    primary: '#A83244',
    primaryText: '#FCFBF8',
    danger: '#E07A74',
    dangerBackground: '#322020',
    dangerBorder: '#5E3636',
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
