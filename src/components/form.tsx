import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const PRIMARY_EXACT = new Set([
  '打卡',
  '＋ 加一本書',
  '加入全家書架',
  '確認匯入',
  '確認還原',
  '儲存',
  '新增',
  '開始掃描',
  '+1 次',
]);

const DANGER_EXACT = new Set(['移除這本書', '刪除這筆', '刪除', '清空']);

function inferVariant(title: string, selected?: boolean): 'default' | 'primary' | 'danger' {
  if (selected !== undefined) return 'default';
  if (PRIMARY_EXACT.has(title) || title.endsWith(' +1') || /^加進書架/.test(title)) return 'primary';
  if (DANGER_EXACT.has(title)) return 'danger';
  return 'default';
}

export function Field({
  onFocus,
  onBlur,
  onClear,
  style,
  ...props
}: TextInputProps & { onClear?: () => void }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  if (onClear) {
    return (
      <View
        style={[
          styles.fieldWrap,
          {
            backgroundColor: theme.backgroundControl,
            borderColor: focused ? theme.borderSelected : theme.border,
          },
          style as StyleProp<ViewStyle>,
        ]}>
        <TextInput
          placeholderTextColor={theme.textSecondary}
          {...props}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.fieldInput, { color: theme.text }]}
        />
        {props.value ? (
          <Pressable
            onPress={onClear}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="清除搜尋"
            style={({ pressed }) => [
              styles.clearButton,
              { backgroundColor: theme.backgroundElement },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.clearText}>
              ✕
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        styles.field,
        {
          color: theme.text,
          backgroundColor: theme.backgroundControl,
          borderColor: focused ? theme.borderSelected : theme.border,
        },
        style,
      ]}
    />
  );
}

export function Button({
  title,
  onPress,
  disabled,
  selected,
  variant,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  variant?: 'default' | 'primary' | 'danger';
}) {
  const theme = useTheme();
  const resolved = variant ?? inferVariant(title, selected);

  let bgType: ThemeColor = 'backgroundControl';
  let borderColor: string = theme.border;
  let textColor: ThemeColor = selected === false ? 'textSecondary' : 'text';

  if (selected) {
    bgType = 'backgroundSelected';
    borderColor = theme.borderSelected;
    textColor = 'textSelected';
  } else if (resolved === 'primary') {
    bgType = 'primary';
    borderColor = theme.primary;
    textColor = 'primaryText';
  } else if (resolved === 'danger') {
    bgType = 'dangerBackground';
    borderColor = theme.dangerBorder;
    textColor = 'danger';
  }

  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView type={bgType} style={[styles.button, { borderColor }, disabled && styles.disabled]}>
        <ThemedText type="smallBold" themeColor={textColor}>
          {title}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: 1,
    fontSize: 16,
  },
  fieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: 1,
    gap: Spacing.two,
  },
  fieldInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: Spacing.two,
    fontSize: 16,
    outlineWidth: 0,
  } as unknown as TextStyle,
  clearButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearText: {
    fontSize: 12,
    lineHeight: 14,
  },
  button: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: 1,
    alignItems: 'center',
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
