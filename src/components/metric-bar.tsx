import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppSymbol } from '@/components/app-symbol';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { fractionIn, inRecommended, type MetricRange } from '@/engine/ranges';
import { useTheme } from '@/hooks/use-theme';

export type MetricBarProps = {
  range: MetricRange;
  /** Valore misurato: NaN = non disponibile. */
  value: number;
  /** Alternativa all'unità della range (es. 'GPS mancante'). */
  unavailableLabel?: string;
};

const VALUE_DIGITS = (value: number, digits: number): string =>
  Number.isFinite(value) ? value.toFixed(digits) : '';

/**
 * Riga metrica con barra: banda verde = intervallo consigliato, pallino = valore.
 * Il valore è verde dentro l'intervallo, ambra fuori. L'icona ⓘ spiega la metrica.
 */
export function MetricBar({ range, value, unavailableLabel }: MetricBarProps) {
  const theme = useTheme();
  const [showHint, setShowHint] = useState(false);

  const available = Number.isFinite(value);
  const good = inRecommended(value, range);

  const bandStart = fractionIn(range.good[0], range.domain);
  const bandEnd = fractionIn(range.good[1], range.domain);
  const bandWidth = Math.max(0, bandEnd - bandStart);
  const marker = fractionIn(value, range.domain);

  const valueColor = !available ? 'textSecondary' : good ? 'tint' : 'warning';
  const valueText = available ? `${VALUE_DIGITS(value, range.digits)} ${range.unit}`.trim() : 'n/d';
  // Verdetto in parole, sotto la barra: "nella zona consigliata" / fuori.
  const verdict = !available
    ? null
    : good
      ? 'nella zona consigliata'
      : value < range.good[0]
        ? 'sotto la zona consigliata'
        : 'sopra la zona consigliata';
  const verdictColor = !available ? theme.textSecondary : good ? '#34C759' : theme.warning;

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Pressable
          onPress={() => setShowHint((current) => !current)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Cosa significa: ${range.label}`}
          style={styles.labelRow}>
          <ThemedText type="small" themeColor="textSecondary">
            {range.label}
          </ThemedText>
          <AppSymbol
            name={showHint ? 'info.circle.fill' : 'info.circle'}
            size={13}
            color={theme.textSecondary}
          />
        </Pressable>
        <ThemedText type="smallBold" themeColor={valueColor}>
          {valueText}
        </ThemedText>
      </View>
      <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
        <View
          style={[
            styles.band,
            { left: `${bandStart * 100}%`, width: `${bandWidth * 100}%` },
          ]}
        />
        {available && (
          <View
            style={[
              styles.marker,
              {
                left: `${marker * 100}%`,
                backgroundColor: good ? '#34C759' : theme.warning,
                borderColor: theme.background,
              },
            ]}
          />
        )}
      </View>
      {showHint && range.hint ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          {range.hint}
        </ThemedText>
      ) : !available && unavailableLabel ? (
        <ThemedText type="small" themeColor="warning" style={styles.note}>
          {unavailableLabel}
        </ThemedText>
      ) : (
        <View style={styles.noteRow}>
          {range.note ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
              {range.note}
            </ThemedText>
          ) : null}
          {verdict && (
            <ThemedText type="smallBold" style={[styles.note, { color: verdictColor }]}>
              {verdict}
            </ThemedText>
          )}
        </View>
      )}
    </View>
  );
}

const TRACK_HEIGHT = 6;
const MARKER_SIZE = 12;

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
  },
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    marginVertical: MARKER_SIZE / 2,
  },
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: '#34C759',
    opacity: 0.55,
  },
  marker: {
    position: 'absolute',
    top: (TRACK_HEIGHT - MARKER_SIZE) / 2,
    width: MARKER_SIZE,
    height: MARKER_SIZE,
    borderRadius: MARKER_SIZE / 2,
    marginLeft: -MARKER_SIZE / 2,
    borderWidth: 2,
    borderColor: '#000000',
  },
  note: {
    fontSize: 11,
    lineHeight: 14,
  },
  noteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  hint: {
    fontSize: 12,
    lineHeight: 16,
  },
});
