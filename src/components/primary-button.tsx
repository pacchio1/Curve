import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  accessibilityLabel?: string;
};

/**
 * Pulsante principale del progetto: 52 px di altezza, radius 16, colore `tint`.
 * La variante secondaria ha bordo colorato e testo `tint`.
 */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  accessibilityLabel,
}: PrimaryButtonProps) {
  const theme = useTheme();
  const isPrimary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isPrimary
          ? { backgroundColor: theme.tint }
          : { borderWidth: 1, borderColor: theme.tint, backgroundColor: 'transparent' },
        (pressed || disabled) && styles.pressed,
      ]}>
      <ThemedText
        type="smallBold"
        style={[styles.label, { color: isPrimary ? '#ffffff' : theme.tint }]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 17,
  },
  pressed: {
    opacity: 0.75,
  },
});
