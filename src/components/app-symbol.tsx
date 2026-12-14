import { SymbolView, type SymbolViewProps } from 'expo-symbols';

export type AppSymbolProps = {
  name: SymbolViewProps['name'];
  size?: number;
  color: string;
  weight?: SymbolViewProps['weight'];
};

/**
 * Icona SF Symbols (iOS). Sulle altre piattaforme non renderizza nulla:
 * l'app di riferimento è iOS, il testo accanto resta leggibile.
 */
export function AppSymbol({ name, size = 20, color, weight }: AppSymbolProps) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight={weight}
      resizeMode="scaleAspectFit"
    />
  );
}
