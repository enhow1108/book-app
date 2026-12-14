import { DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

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
    primary: Colors.light.link,
    background: Colors.light.background,
    card: Colors.light.backgroundControl,
    text: Colors.light.text,
    border: Colors.light.border,
  },
};

export default function TabLayout() {
  return (
    <ThemeProvider value={MujiLightTheme}>
      <StoreProvider>
        <SyncProvider>
          <AnimatedSplashOverlay />
          <AppTabs />
        </SyncProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
