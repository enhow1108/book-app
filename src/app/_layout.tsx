import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { Colors } from '@/constants/theme';
import { StoreProvider } from '@/data/store';
import { SyncProvider } from '@/sync/sync-provider';

SplashScreen.preventAutoHideAsync();

const MujiLightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.light.primary,
    background: Colors.light.background,
    card: Colors.light.backgroundControl,
    text: Colors.light.text,
    border: Colors.light.border,
  },
};

const MujiDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.dark.primary,
    background: Colors.dark.background,
    card: Colors.dark.backgroundControl,
    text: Colors.dark.text,
    border: Colors.dark.border,
  },
};

export default function TabLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? MujiDarkTheme : MujiLightTheme}>
      <StoreProvider>
        <SyncProvider>
          <AnimatedSplashOverlay />
          <AppTabs />
        </SyncProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
