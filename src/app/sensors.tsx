import { Accelerometer, DeviceMotion, Gyroscope } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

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
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const accelCount = useRef(0);
  const gyroCount = useRef(0);
  const startedAt = useRef(0);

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
    };
  }, []);

  function startMeasurement() {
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

    startedAt.current = Date.now();

    setTimeout(() => {
      accelSubscription.remove();
      gyroSubscription.remove();

      const seconds = (Date.now() - startedAt.current) / 1000;
      setResult({
        accelSamples: accelCount.current,
        gyroSamples: gyroCount.current,
        seconds,
        hz: seconds > 0 ? accelCount.current / seconds : 0,
      });
      setRunning(false);
    }, MEASURE_MS);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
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

        <Pressable onPress={startMeasurement} disabled={running}>
          <ThemedView type="backgroundElement" style={[styles.button, running && styles.buttonBusy]}>
            <ThemedText type="smallBold">
              {running ? 'Misura in corso…' : `Misura ${MEASURE_MS / 1000} s`}
            </ThemedText>
          </ThemedView>
        </Pressable>

        {result && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Risultato</ThemedText>
            <View style={styles.rows}>
              <Row label="Campioni accel" value={String(result.accelSamples)} />
              <Row label="Campioni giro" value={String(result.gyroSamples)} />
              <Row label="Durata" value={`${result.seconds.toFixed(2)} s`} />
              <Row label="Rate misurato" value={`${result.hz.toFixed(1)} Hz`} />
            </View>
            {result.hz < 80 && (
              <ThemedText type="small" themeColor="textSecondary">
                Sotto gli 80 Hz: troppo basso per le metriche.
              </ThemedText>
            )}
          </ThemedView>
        )}

        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          Test in foreground. La registrazione in background è la Fase 2.
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary">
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
    paddingTop: Spacing.four,
    gap: Spacing.three,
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
  button: {
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  buttonBusy: {
    opacity: 0.6,
  },
  note: {
    textAlign: 'center',
  },
});
