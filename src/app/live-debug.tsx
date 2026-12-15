import { Accelerometer, Gyroscope } from 'expo-sensors';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import {
  LiveTurnTracker,
  edgeAngleDeg,
  initialAttitude,
  madgwickStep,
  qRotate,
  vNormalize,
  type Quat,
  type Vec3,
} from '@/engine';
import { useTheme } from '@/hooks/use-theme';

/**
 * Debug live della direzione: stessa macchina a stati del motore offline
 * (soglie enter/exit, smussamento ~0.15 s) ma in tempo reale, cosi' si vede
 * subito se il telefono in tasca/mano viene letto come curva a sinistra,
 * a destra o dritto — prima di registrare una sessione intera.
 */

interface LiveSnapshot {
  arrow: string;
  stateLabel: string;
  yawDegS: number;
  edgeDeg: number;
  verticalG: number;
  accel: Vec3;
  leftTurns: number;
  rightTurns: number;
  currentAngleDeg: number;
  currentDurationS: number;
}

const INITIAL_SNAPSHOT: LiveSnapshot = {
  arrow: '—',
  stateLabel: 'aspetto i sensori…',
  yawDegS: 0,
  edgeDeg: 0,
  verticalG: 0,
  accel: [0, 0, 0],
  leftTurns: 0,
  rightTurns: 0,
  currentAngleDeg: 0,
  currentDurationS: 0,
};

export default function LiveDebugScreen() {
  const theme = useTheme();
  const [snap, setSnap] = useState<LiveSnapshot>(INITIAL_SNAPSHOT);

  const trackerRef = useRef(new LiveTurnTracker());
  const quatRef = useRef<Quat | null>(null);
  const lastGyroRef = useRef<Vec3>([0, 0, 0]);
  const lastTimeRef = useRef<number | null>(null);
  const edgeRef = useRef(0);
  const verticalRef = useRef(0);
  const accelRef = useRef<Vec3>([0, 0, 0]);
  const hasDataRef = useRef(false);

  useEffect(() => {
    Accelerometer.setUpdateInterval(10);
    Gyroscope.setUpdateInterval(10);

    const gyroSub = Gyroscope.addListener((sample) => {
      if (Number.isFinite(sample.x) && Number.isFinite(sample.y) && Number.isFinite(sample.z)) {
        lastGyroRef.current = [sample.x, sample.y, sample.z];
      }
    });

    const accelSub = Accelerometer.addListener((sample) => {
      const accel: Vec3 = [sample.x, sample.y, sample.z];
      if (!accel.every((value) => Number.isFinite(value))) {
        return;
      }
      const now = Date.now();
      const dt =
        lastTimeRef.current === null
          ? 0
          : Math.min(0.05, Math.max(0, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      if (quatRef.current === null) {
        quatRef.current = initialAttitude(vNormalize(accel));
      }
      quatRef.current = madgwickStep(quatRef.current, lastGyroRef.current, accel, dt);

      const skiNormal = qRotate(quatRef.current, [0, 0, 1]);
      edgeRef.current = edgeAngleDeg(skiNormal);
      verticalRef.current = qRotate(quatRef.current, accel)[2];
      accelRef.current = accel;
      hasDataRef.current = true;

      const yawRateWorld = qRotate(quatRef.current, lastGyroRef.current)[2];
      trackerRef.current.push(yawRateWorld, dt);
    });

    const uiTimer = setInterval(() => {
      const t = trackerRef.current.snapshot();
      if (!hasDataRef.current) {
        return;
      }
      // Specchio da schermo verso l'utente: chi tiene il telefono davanti a
      // se' e lo ruota verso la propria sinistra compie una rotazione oraria
      // vista dall'alto, cioe' una "destra" per il motore (che ragiona come
      // lo sciatore, inerente al mondo). In tasca il segno del motore resta
      // quello giusto; qui la freccia segue la prospettiva di chi guarda.
      setSnap({
        arrow: t.state === 'right' ? '←' : t.state === 'left' ? '→' : '—',
        stateLabel:
          t.state === 'right'
            ? 'SX — verso la tua sinistra'
            : t.state === 'left'
              ? 'DX — verso la tua destra'
              : 'dritto / fermo',
        yawDegS: -t.yawRateDegS,
        edgeDeg: edgeRef.current,
        verticalG: verticalRef.current,
        accel: accelRef.current,
        leftTurns: t.rightTurns,
        rightTurns: t.leftTurns,
        currentAngleDeg: t.currentAngleDeg,
        currentDurationS: t.currentDurationS,
      });
    }, 100);

    return () => {
      accelSub.remove();
      gyroSub.remove();
      clearInterval(uiTimer);
    };
  }, []);

  const reset = () => {
    trackerRef.current.reset();
    quatRef.current = null;
    lastTimeRef.current = null;
  };

  const inTurn = snap.stateLabel.includes('curva');
  const edgeFrac = Math.min(1, Math.max(0, snap.edgeDeg / 90));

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
            Debug live
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Muovi il telefono come in curva: la freccia segue la stessa logica del motore.
            Entra sopra ~20°/s di rotazione, esce sotto ~7°/s. Con lo schermo verso di te
            sinistra/destra sono specchiate rispetto al motore: in tasca, girando a
            sinistra, la direzione ruota in senso antiorario dall’alto.
          </ThemedText>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText
              style={[
                styles.arrow,
                { color: inTurn ? theme.tint : theme.textSecondary },
              ]}>
              {snap.arrow}
            </ThemedText>
            <ThemedText
              type="smallBold"
              themeColor={inTurn ? 'tint' : 'textSecondary'}
              style={styles.stateLabel}>
              {snap.stateLabel}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.centered}>
              rotazione {snap.yawDegS >= 0 ? '+' : ''}
              {snap.yawDegS.toFixed(0)}°/s (positivo = verso la tua sinistra, schermo verso di te)
            </ThemedText>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.tiltRow}>
              <View style={styles.gaugeColumn}>
                <View style={[styles.gaugeTrack, { backgroundColor: theme.backgroundSelected }]}>
                  <View
                    style={[
                      styles.gaugeFill,
                      {
                        height: `${edgeFrac * 100}%`,
                        backgroundColor: theme.tint,
                      },
                    ]}
                  />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  altezza
                </ThemedText>
              </View>
              <View style={styles.tiltValues}>
                <Row
                  label="Inclinazione stimata"
                  value={`${snap.edgeDeg.toFixed(0)}°`}
                />
                <Row
                  label="Componente verticale (mondo)"
                  value={`${snap.verticalG.toFixed(2)} g`}
                />
                <ThemedText type="small" themeColor="textSecondary">
                  La colonna è l’altezza dell’inclinazione: a telefono piatto è vuota, a
                  90° è piena. È la stima sul telefono (femore), non lo sci.
                </ThemedText>
              </View>
            </View>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Curve rilevate in diretta</ThemedText>
            <Row label="← Sinistra" value={`${snap.leftTurns}`} />
            <Row label="→ Destra" value={`${snap.rightTurns}`} />
            <Row
              label="Curva corrente"
              value={`${snap.currentAngleDeg.toFixed(0)}° · ${snap.currentDurationS.toFixed(1)} s`}
            />
            <ThemedText type="small" themeColor="textSecondary">
              Contano solo le curve sopra durata e angolo minimi del motore: i conteggi
              devono coincidere (a meno dello smussamento) con quelli della sessione salvata.
            </ThemedText>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Valori grezzi</ThemedText>
            <Row
              label="Accelerometro x/y/z"
              value={`${snap.accel[0].toFixed(2)} / ${snap.accel[1].toFixed(2)} / ${snap.accel[2].toFixed(2)} g`}
            />
            <Row label="Rotazione orizzontale" value={`${snap.yawDegS.toFixed(1)} °/s`} />
          </ThemedView>

          <PrimaryButton label="Azzera conteggi e orientamento" variant="secondary" onPress={reset} />
        </ScrollView>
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.four,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
    alignItems: 'stretch',
  },
  arrow: {
    fontSize: 120,
    lineHeight: 128,
    textAlign: 'center',
    fontWeight: '700',
  },
  stateLabel: {
    textAlign: 'center',
    fontSize: 17,
  },
  centered: {
    textAlign: 'center',
  },
  tiltRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  gaugeColumn: {
    alignItems: 'center',
    gap: Spacing.one,
  },
  gaugeTrack: {
    width: 44,
    height: 130,
    borderRadius: 10,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  gaugeFill: {
    width: '100%',
  },
  tiltValues: {
    flex: 1,
    gap: Spacing.two,
    justifyContent: 'center',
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
});
