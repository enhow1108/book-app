import { View, type ViewProps } from 'react-native';

import { ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedViewProps = ViewProps & {
  lightColor?: string;
  darkColor?: string;
  type?: ThemeColor;
};

export function ThemedView({ style, lightColor, darkColor, type, ...otherProps }: ThemedViewProps) {
  const theme = useTheme();
  const surfaceStyle =
    type === 'backgroundElement'
      ? { backgroundColor: theme.backgroundElement, borderWidth: 1, borderColor: theme.border }
      : { backgroundColor: theme[type ?? 'background'] };

  return <View style={[surfaceStyle, style]} {...otherProps} />;
}
