import { Accelerometer, DeviceMotion, Gyroscope } from 'expo-sensors';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const MEASURE_MS = 5000;
const INTERVAL_MS = 10;

type Availability = {
  accelerometer: boolean;
  gyroscope: boolean;
  deviceMotion: boolean;
};

type Result = {
  accelSamples: number;
  gyroSamples: number;
  seconds: number;
  hz: number;
};

function yesNo(value: boolean) {
  return value ? 'disponibile' : 'non disponibile';
}

export default function SensorsScreen() {
  const theme = useTheme();
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const accelCount = useRef(0);
  const gyroCount = useRef(0);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const removeListeners = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      Accelerometer.isAvailableAsync(),
      Gyroscope.isAvailableAsync(),
      DeviceMotion.isAvailableAsync(),
    ]).then(([accelerometer, gyroscope, deviceMotion]) => {
      if (!cancelled) {
        setAvailability({ accelerometer, gyroscope, deviceMotion });
      }
    });

    return () => {
      cancelled = true;
      if (timer.current) {
        clearTimeout(timer.current);
      }
      removeListeners.current?.();
    };
  }, []);

  const startMeasurement = useCallback(() => {
    if (running) {
      return;
    }

    setRunning(true);
    setResult(null);
    accelCount.current = 0;
    gyroCount.current = 0;

    Accelerometer.setUpdateInterval(INTERVAL_MS);
    Gyroscope.setUpdateInterval(INTERVAL_MS);

    const accelSubscription = Accelerometer.addListener(() => {
      accelCount.current += 1;
    });
    const gyroSubscription = Gyroscope.addListener(() => {
      gyroCount.current += 1;
    });
    removeListeners.current = () => {
      accelSubscription.remove();
      gyroSubscription.remove();
    };

    startedAt.current = Date.now();

    timer.current = setTimeout(() => {
      removeListeners.current?.();
      removeListeners.current = null;
      timer.current = null;

      const seconds = (Date.now() - startedAt.current) / 1000;
      setResult({
        accelSamples: accelCount.current,
        gyroSamples: gyroCount.current,
        seconds,
        hz: seconds > 0 ? accelCount.current / seconds : 0,
      });
      setRunning(false);
    }, MEASURE_MS);
  }, [running]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={16} accessibilityRole="button">
            <ThemedText type="small" themeColor="tint">
              Indietro
            </ThemedText>
          </Pressable>
          <ThemedText type="subtitle" style={styles.title}>
            Test sensori
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Accelerometro e giroscopio, 5 secondi in foreground.
          </ThemedText>
        </View>

        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Sensori</ThemedText>
          {availability ? (
            <View style={styles.rows}>
              <Row label="Accelerometro" value={yesNo(availability.accelerometer)} />
              <Row label="Giroscopio" value={yesNo(availability.gyroscope)} />
              <Row label="DeviceMotion" value={yesNo(availability.deviceMotion)} />
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Verifica in corso…
            </ThemedText>
          )}
        </ThemedView>

        <Pressable
          accessibilityRole="button"
          disabled={running}
          onPress={startMeasurement}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.tint },
            (pressed || running) && styles.pressed,
          ]}>
          <ThemedText type="smallBold" style={styles.buttonLabel}>
            {running ? `Misura in corso…` : `Misura ${MEASURE_MS / 1000} s`}
          </ThemedText>
        </Pressable>

        {result && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.rateRow}>
              <ThemedText type="subtitle" style={styles.rate}>
                {result.hz.toFixed(0)} Hz
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                rate accelerometro
              </ThemedText>
            </View>
            <View style={styles.rows}>
              <Row label="Campioni accelerometro" value={String(result.accelSamples)} />
              <Row label="Campioni giroscopio" value={String(result.gyroSamples)} />
              <Row label="Durata" value={`${result.seconds.toFixed(2)} s`} />
            </View>
            <ThemedText type="small" themeColor={result.hz < 80 ? 'text' : 'textSecondary'}>
              {result.hz < 80
                ? 'Sotto gli 80 Hz: la banda 20–45 Hz non e’ misurabile, servira’ il GPS.'
                : 'Rate sufficiente per vibrazioni e zero crossing.'}
            </ThemedText>
          </ThemedView>
        )}

        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          La registrazione con schermo spento arriva nella Fase 2.
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.rowLabel}>
        {label}
      </ThemedText>
      <ThemedText type="small">{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  rows: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowLabel: {
    flexShrink: 1,
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
  },
  rate: {
    fontSize: 32,
    lineHeight: 38,
  },
  button: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    color: '#ffffff',
    fontSize: 17,
  },
  pressed: {
    opacity: 0.75,
  },
  note: {
    textAlign: 'center',
    marginTop: 'auto',
  },
});
