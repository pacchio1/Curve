import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { DEFAULT_THRESHOLDS, THRESHOLDS_CALIBRATED } from '@/engine';

const THRESHOLD_ROWS: { key: keyof typeof DEFAULT_THRESHOLDS; label: string; unit: string; note: string }[] = [
  {
    key: 'slipMaxDeg',
    label: 'Slip massimo',
    unit: '°',
    note: 'sotto questa soglia la curva è carve',
  },
  {
    key: 'vibrationMaxG2',
    label: 'Vibrazione massima',
    unit: 'g²',
    note: 'potenza 20–45 Hz: sopra è skid',
  },
  {
    key: 'minTurnDurationS',
    label: 'Durata minima curva',
    unit: 's',
    note: 'curve più corte vengono scartate',
  },
  {
    key: 'yawEnterRadS',
    label: 'Yaw per entrare',
    unit: 'rad/s',
    note: 'isteresi: soglia di ingresso',
  },
  {
    key: 'yawExitRadS',
    label: 'Yaw per uscire',
    unit: 'rad/s',
    note: 'isteresi: soglia di uscita',
  },
  {
    key: 'minTurnAngleDeg',
    label: 'Rotazione minima',
    unit: '°',
    note: 'per considerarla una curva',
  },
  {
    key: 'mergeGapS',
    label: 'Pausa massima',
    unit: 's',
    note: 'tra due archi della stessa curva',
  },
  {
    key: 'minSpeedMps',
    label: 'Velocità minima GPS',
    unit: 'm/s',
    note: 'sotto, il raggio non è affidabile',
  },
];

export default function SettingsScreen() {
  const version = Constants.expoConfig?.version ?? '0.0.0';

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
            Impostazioni
          </ThemedText>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Soglie</ThemedText>
            {!THRESHOLDS_CALIBRATED && (
              <ThemedText type="small" themeColor="warning">
                Non calibrate: valori plausibili, non misurati sulla neve. Le metriche che ne
                dipendono (carving %, carve/skid) sono indicative.
              </ThemedText>
            )}
            {THRESHOLD_ROWS.map((row) => (
              <View key={row.key} style={styles.row}>
                <View style={styles.rowMain}>
                  <ThemedText type="small">{row.label}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {row.note}
                  </ThemedText>
                </View>
                <ThemedText type="small">
                  {DEFAULT_THRESHOLDS[row.key]} {row.unit}
                </ThemedText>
              </View>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              Le soglie sono lette da src/engine/thresholds.ts e incluse negli export JSON
              (config/thresholds.json nel repo).
            </ThemedText>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Registrazione</ThemedText>
            <View style={styles.row}>
              <ThemedText type="small">Rate target</ThemedText>
              <ThemedText type="small">100 Hz</ThemedText>
            </View>
            <View style={styles.row}>
              <ThemedText type="small">Sorgente</ThemedText>
              <ThemedText type="small">IMU iPhone (accel + giro)</ThemedText>
            </View>
            <View style={styles.row}>
              <ThemedText type="small">Background</ThemedText>
              <ThemedText type="small">posizione “Sempre” (B1)</ThemedText>
            </View>
            <View style={styles.row}>
              <ThemedText type="small">Unità</ThemedText>
              <ThemedText type="small">g, rad/s, m, °</ThemedText>
            </View>
            <View style={styles.row}>
              <ThemedText type="small">Versione</ThemedText>
              <ThemedText type="small">{version}</ThemedText>
            </View>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Dati</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Tutto resta sul telefono: nessun account, nessun server. Export JSON/CSV/NDJSON
              dalla schermata della sessione; import CSV/JSON da file.
            </ThemedText>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Limiti noti</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Il femore non è lo sci: edge e carico sono stime. Il GPS di iOS è raggruppato
              (~0,3 Hz) e rumoroso a bassa velocità. La pressione plantare non è misurata. Le
              soglie non sono validate su neve. Non usare per decisioni di sicurezza.
            </ThemedText>
          </ThemedView>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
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
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowMain: {
    flexShrink: 1,
    gap: Spacing.half,
  },
});
