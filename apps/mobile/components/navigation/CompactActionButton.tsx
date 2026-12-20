import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/lib/theme';

export type CompactActionSymbol = ComponentProps<typeof SymbolView>['name'];

type CompactActionButtonProps = {
  label: string;
  symbol: CompactActionSymbol;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
};

export function CompactActionButton({
  label,
  symbol,
  onPress,
  loading = false,
  disabled = false,
}: CompactActionButtonProps) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled || loading}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? theme.subtle : theme.surface,
          borderColor: theme.line,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <SymbolView name={symbol} tintColor={theme.primary} size={19} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
