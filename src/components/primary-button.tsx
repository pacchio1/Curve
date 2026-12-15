import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  /** Compatto per griglie 2x2: carattere piu' piccolo, niente 52 px fissi. */
  compact?: boolean;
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
  compact = false,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const theme = useTheme();
  const isFilled = variant === 'primary' || variant === 'danger';
  const filledColor = variant === 'danger' ? '#D70015' : theme.tint;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        isFilled
          ? { backgroundColor: filledColor }
          : { borderWidth: 1, borderColor: theme.tint, backgroundColor: 'transparent' },
        (pressed || disabled) && styles.pressed,
      ]}>
      <ThemedText
        type="smallBold"
        style={[
          styles.label,
          compact && styles.labelCompact,
          { color: isFilled ? '#ffffff' : theme.tint },
        ]}>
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
    textAlign: 'center',
  },
  buttonCompact: {
    // Altezza fissa per tutta la griglia 2x2: contiene due righe di testo e
    // garantisce pulsanti geometricamente uguali (flex:1 da solo non
    // riempiva in modo affidabile nella cella).
    height: 60,
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  labelCompact: {
    fontSize: 15,
    lineHeight: 19,
    // Il testo deve poter andare a capo nella cella, mai essere troncato.
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.75,
  },
});
