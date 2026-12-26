import {
  defaultTabsSlotRender,
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { Freeze } from 'react-freeze';
import { Pressable, View, StyleSheet, useWindowDimensions, type PressableProps, type ViewStyle } from 'react-native';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} renderFn={frozenWhenHidden} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="checkin" href="/" asChild>
            <TabButton icon="📖">打卡</TabButton>
          </TabTrigger>
          <TabTrigger name="shelf" href="/shelf" asChild>
            <TabButton icon="📚">書架</TabButton>
          </TabTrigger>
          <TabTrigger name="library" href="/library" asChild>
            <TabButton icon="🏛">借還</TabButton>
          </TabTrigger>
          <TabTrigger name="history" href="/history" asChild>
            <TabButton icon="📊">紀錄</TabButton>
          </TabTrigger>
          <TabTrigger name="children" href="/children" asChild>
            <TabButton icon="👶">孩子</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

// Tabs already visited stay mounted. Without this every hidden tab redraws on each tap, re-sorting the
// family's thousands of books and logs; frozen, a tab catches up only when it's shown again.
const frozenWhenHidden: typeof defaultTabsSlotRender = (descriptor, options) =>
  defaultTabsSlotRender(
    { ...descriptor, render: () => <Freeze freeze={!options.isFocused}>{descriptor.render()}</Freeze> },
    options,
  );

export function TabButton({ children, icon, isFocused, ...props }: TabTriggerSlotProps & { icon?: string }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 480;
  return (
    <Pressable
      {...(props as PressableProps)}
      style={({ pressed }) => [compact && styles.compactTabPressable, pressed && styles.pressed]}>
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundControl'}
        style={[
          styles.tabButtonView,
          compact && styles.compactTabButtonView,
          {
            borderColor: isFocused ? theme.borderSelected : 'transparent',
            backgroundColor: isFocused ? theme.backgroundSelected : 'transparent',
          },
        ]}>
        {icon ? (
          <ThemedText aria-hidden={true} style={compact ? styles.compactTabIcon : styles.tabIcon}>
            {icon}
          </ThemedText>
        ) : null}
        <ThemedText
          numberOfLines={1}
          type={isFocused ? 'smallBold' : 'small'}
          themeColor={isFocused ? 'textSelected' : 'textSecondary'}
          style={compact && styles.compactTabLabel}>
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const { width } = useWindowDimensions();
  const compact = width < 480;
  const glassStyle = {
    backgroundColor: dark ? 'rgba(38, 35, 29, 0.94)' : 'rgba(255, 255, 255, 0.94)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  } as unknown as ViewStyle;

  return (
    <View {...props} pointerEvents="box-none" style={styles.tabListContainer}>
      <ThemedView
        type="backgroundControl"
        style={[
          styles.innerContainer,
          compact && styles.compactInnerContainer,
          { borderColor: theme.border },
          glassStyle,
        ]}>
        {!compact ? (
          <View style={styles.brandRow}>
            <ThemedText type="smallBold" style={styles.brandText}>
              小書蟲
            </ThemedText>
          </View>
        ) : null}

        {props.children}
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Docked at the bottom like a phone app's tab bar, so it never covers a screen's header.
  tabListContainer: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: 10,
    borderWidth: 1,
    shadowColor: '#2B2926',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.one,
    maxWidth: MaxContentWidth,
  },
  compactInnerContainer: {
    paddingHorizontal: Spacing.two,
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    marginRight: 'auto',
    paddingLeft: Spacing.two,
  },
  brandText: {
    letterSpacing: 1.5,
  },
  pressed: {
    opacity: 0.7,
  },
  compactTabPressable: {
    flex: 1,
  },
  tabButtonView: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: 6,
    borderWidth: 1,
  },
  compactTabButtonView: {
    flexDirection: 'column',
    gap: 2,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  tabIcon: {
    fontSize: 15,
    lineHeight: 20,
  },
  compactTabIcon: {
    fontSize: 18,
    lineHeight: 22,
  },
  compactTabLabel: {
    fontSize: 12,
    lineHeight: 16,
  },
});
