import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputProps } from 'react-native';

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

export function Field({ onFocus, onBlur, style, ...props }: TextInputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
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
