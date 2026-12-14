import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration } from '@/data/format';
import {
  extractChannel,
  mergeChannels,
  suggestAccelUnit,
  type AccelUnit,
  type GyroUnit,
} from '@/data/import/channels';
import {
  guessMapping,
  MAX_CSV_ROWS,
  parseCsv,
  unitHint,
  type CsvMapping,
  type CsvTable,
} from '@/data/import/csv';
import { parseCurveExport, saveInputFromExport } from '@/data/import/json';
import { saveImportedSession } from '@/data/import/save';
import type { SessionDevice } from '@/data/session-types';

interface Triple {
  x: number | null;
  y: number | null;
  z: number | null;
}

interface LoadedCsv {
  name: string;
  table: CsvTable;
  time: number | null;
  accel: Triple;
  gyro: Triple;
  /** Unita' suggerite dal contenuto (m/s2 se il modulo e' ~9.8). */
  suggestedAccelUnit: AccelUnit;
  suggestedGyroUnit: GyroUnit;
}

type PickerTarget = { file: number; field: 'time' | 'accel-x' | 'accel-y' | 'accel-z' | 'gyro-x' | 'gyro-y' | 'gyro-z' };

function isComplete(triple: Triple): boolean {
  return triple.x !== null && triple.y !== null && triple.z !== null;
}

function toMapping(file: LoadedCsv, triple: Triple): CsvMapping {
  return { time: file.time, x: triple.x, y: triple.y, z: triple.z };
}

function deviceInfo(): SessionDevice {
  return {
    model: Device.modelName ?? null,
    osVersion: Device.osVersion ?? null,
    role: 'single',
  };
}

function columnOptions(table: CsvTable): { index: number; label: string }[] {
  return Array.from({ length: table.columnCount }, (_, index) => ({
    index,
    label: table.headers?.[index] ?? `Colonna ${index + 1}`,
  }));
}

function unitLabel(unit: AccelUnit): string {
  return unit === 'g' ? 'g (gravità inclusa)' : 'm/s²';
}

export default function ImportScreen() {
  const [files, setFiles] = useState<LoadedCsv[]>([]);
  const [accelUnit, setAccelUnit] = useState<AccelUnit>('g');
  const [gyroUnit, setGyroUnit] = useState<GyroUnit>('rad');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<PickerTarget | null>(null);

  const accelFileIndex = files.findIndex((file) => isComplete(file.accel));
  const gyroFileIndex = files.findIndex((file) => isComplete(file.gyro));
  const accelFile = accelFileIndex >= 0 ? files[accelFileIndex] : null;
  const gyroFile = gyroFileIndex >= 0 ? files[gyroFileIndex] : null;
  const ready = accelFile !== null && gyroFile !== null;

  const preview = useMemo(() => {
    if (!accelFile) {
      return null;
    }
    const channel = extractChannel(
      accelFile.table,
      toMapping(accelFile, accelFile.accel),
      'accel',
      { accelUnit }
    );
    if (!channel) {
      return null;
    }
    const hz = channel.dtMedianS > 0 ? 1 / channel.dtMedianS : NaN;
    const sample = channel.v.slice(0, 500).map((vector) => norm(vector)).sort((a, b) => a - b);
    const magnitudeG = sample.length > 0 ? sample[Math.floor(sample.length / 2)] : NaN;
    return { channel, hz, magnitudeG };
  }, [accelFile, accelUnit]);

  const loadCsv = useCallback((name: string, text: string) => {
    const table = parseCsv(text, MAX_CSV_ROWS);
    if (table.rows.length < 10) {
      setError('Il file ha meno di 10 righe di dati: non basta per una sessione.');
      return;
    }
    const accelMapping = guessMapping(table.headers, name, 'accel');
    const gyroMapping = guessMapping(table.headers, name, 'gyro');
    const hint = unitHint(table.headers);

    let suggestedAccelUnit: AccelUnit = hint.accel ?? 'g';
    if (isComplete({ x: accelMapping.x, y: accelMapping.y, z: accelMapping.z })) {
      const probe = extractChannel(table, { ...accelMapping }, 'accel', { accelUnit: 'g' });
      const fromMagnitude = probe ? suggestAccelUnit(probe.magnitudeMedian) : null;
      if (fromMagnitude) {
        suggestedAccelUnit = fromMagnitude;
      }
    }
    const suggestedGyroUnit: GyroUnit = hint.gyro ?? 'rad';

    setFiles((previous) => [
      ...previous,
      {
        name,
        table,
        time: accelMapping.time ?? gyroMapping.time,
        accel: { x: accelMapping.x, y: accelMapping.y, z: accelMapping.z },
        gyro: { x: gyroMapping.x, y: gyroMapping.y, z: gyroMapping.z },
        suggestedAccelUnit,
        suggestedGyroUnit,
      },
    ]);
    setAccelUnit((current) => (files.length === 0 ? suggestedAccelUnit : current));
    setGyroUnit((current) => (files.length === 0 ? suggestedGyroUnit : current));
    setExpanded(null);
  }, [files.length]);

  const pickFile = useCallback(async () => {
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: '*/*',
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }
      const asset = result.assets[0];
      setBusy('Lettura del file…');
      // Lascia disegnare lo stato "occupato" prima del parsing sincrono.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const text = await new File(asset.uri).text();

      if (asset.name.toLowerCase().endsWith('.json') || asset.mimeType === 'application/json') {
        const parsed = parseCurveExport(text);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        const data = parsed.data;
        Alert.alert(
          'Importare questa sessione?',
          `${data.turns.length} curve · ${formatDuration(data.summary.durationS ?? 0)} · ${data.sampleRateHz} Hz\n` +
            'Il JSON contiene il riepilogo, non i campioni grezzi: le metriche non vengono ricalcolate.',
          [
            { text: 'Annulla', style: 'cancel' },
            {
              text: 'Importa',
              onPress: () => {
                const appVersion = Constants.expoConfig?.version ?? '0.0.0';
                const saved = saveImportedSession(
                  saveInputFromExport(data, appVersion, deviceInfo())
                );
                if (!saved) {
                  setError('Salvataggio non riuscito.');
                  return;
                }
                router.replace(`/session/${saved.meta.id}`);
              },
            },
          ]
        );
        return;
      }

      loadCsv(asset.name, text);
    } catch (cause) {
      console.warn('curve: import fallito', cause);
      setError(cause instanceof Error ? cause.message : 'Lettura del file non riuscita.');
    } finally {
      setBusy(null);
    }
  }, [loadCsv]);

  const chooseColumn = useCallback(
    (target: PickerTarget, columnIndex: number | null) => {
      setFiles((previous) =>
        previous.map((file, index) => {
          if (index !== target.file) {
            return file;
          }
          if (target.field === 'time') {
            return { ...file, time: columnIndex };
          }
          const [kind, axis] = target.field.split('-') as ['accel' | 'gyro', 'x' | 'y' | 'z'];
          return { ...file, [kind]: { ...file[kind], [axis]: columnIndex } };
        })
      );
      setExpanded(null);
    },
    []
  );

  const save = useCallback(() => {
    if (!accelFile || !gyroFile) {
      return;
    }
    setError(null);
    setBusy('Analisi dei campioni…');
    setTimeout(() => {
      try {
        const accel = extractChannel(
          accelFile.table,
          toMapping(accelFile, accelFile.accel),
          'accel',
          { accelUnit }
        );
        const gyro = extractChannel(
          gyroFile.table,
          toMapping(gyroFile, gyroFile.gyro),
          'gyro',
          { gyroUnit }
        );
        if (!accel || !gyro) {
          setError('Colonne non valide: nessun campione numerico utilizzabile.');
          return;
        }
        const merged = mergeChannels(accel, gyro, 0.2);
        if (merged.samples.length < 10) {
          setError(
            'I due file non si sovrappongono nel tempo (meno di 10 campioni appaiati). ' +
              'Devono essere due esportazioni della stessa registrazione.'
          );
          return;
        }

        const rateHz = accel.dtMedianS > 0 ? 1 / accel.dtMedianS : 100;
        const targetRateHz = Math.max(1, Math.min(500, Math.round(rateHz)));
        const startedAt = merged.epochStartMs
          ? new Date(merged.epochStartMs).toISOString()
          : new Date().toISOString();

        const result = saveImportedSession({
          appVersion: Constants.expoConfig?.version ?? '0.0.0',
          source: 'csv',
          device: deviceInfo(),
          startedAt,
          targetRateHz,
          gps: false,
          samples: merged.samples,
        });
        if (!result) {
          setError('Salvataggio non riuscito.');
          return;
        }
        router.replace(`/session/${result.meta.id}`);
      } catch (cause) {
        console.warn('curve: salvataggio import fallito', cause);
        setError(cause instanceof Error ? cause.message : 'Salvataggio non riuscito.');
      } finally {
        setBusy(null);
      }
    }, 50);
  }, [accelFile, accelUnit, gyroFile, gyroUnit]);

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
            Importa
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            CSV di Sensor Logger / phyphox con accel e giroscopio, oppure un JSON esportato da
            curve.
          </ThemedText>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {files.map((file, index) => (
            <ThemedView key={`${file.name}-${index}`} type="backgroundElement" style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitle}>
                  <ThemedText type="smallBold">{file.name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {file.table.rows.length} righe · {file.table.columnCount} colonne
                    {file.table.truncated ? ' · troncato' : ''}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={() => setFiles((previous) => previous.filter((_, i) => i !== index))}
                  hitSlop={8}
                  accessibilityRole="button">
                  <ThemedText type="small" themeColor="warning">
                    Rimuovi
                  </ThemedText>
                </Pressable>
              </View>

              <ColumnField
                label="Tempo"
                file={file}
                fileIndex={index}
                field="time"
                value={file.time}
                expanded={expanded}
                onToggle={setExpanded}
                onSelect={chooseColumn}
              />

              {shouldShowChannel(files, index, 'accel') && (
                <ChannelFields
                  kind="accel"
                  file={file}
                  fileIndex={index}
                  expanded={expanded}
                  onToggle={setExpanded}
                  onSelect={chooseColumn}
                />
              )}
              {shouldShowChannel(files, index, 'gyro') && (
                <ChannelFields
                  kind="gyro"
                  file={file}
                  fileIndex={index}
                  expanded={expanded}
                  onToggle={setExpanded}
                  onSelect={chooseColumn}
                />
              )}

              <View style={styles.previewBlock}>
                <ThemedText type="small" themeColor="textSecondary">
                  Prime righe
                </ThemedText>
                <ThemedText type="code" themeColor="textSecondary">
                  {file.table.rows
                    .slice(0, 2)
                    .map((row) => row.slice(0, 6).join(' · '))
                    .join('\n')}
                </ThemedText>
              </View>
            </ThemedView>
          ))}

          {files.length === 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Come esportare</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Sensor Logger: esporta Accelerometer e Gyroscope in CSV separati e importali
                entrambi qui. phyphox: un solo CSV con entrambi i sensori. Servono
                l&apos;accelerazione con la gravità inclusa e il giroscopio in rad/s (o °/s).
              </ThemedText>
            </ThemedView>
          ) : null}

          {ready && (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Unità</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Se sono sbagliate, le metriche sono sbagliate. Controlla il modulo mediano.
              </ThemedText>
              <Segmented
                options={[
                  { value: 'g', label: unitLabel('g') },
                  { value: 'mps2', label: unitLabel('mps2') },
                ]}
                selected={accelUnit}
                onSelect={(value) => setAccelUnit(value as AccelUnit)}
              />
              <Segmented
                options={[
                  { value: 'rad', label: 'rad/s' },
                  { value: 'deg', label: '°/s' },
                ]}
                selected={gyroUnit}
                onSelect={(value) => setGyroUnit(value as GyroUnit)}
              />
              {preview && (
                <ThemedText type="small" themeColor="textSecondary">
                  Accel: modulo mediano {formatNumber(preview.magnitudeG)} g · Δt{' '}
                  {(preview.channel.dtMedianS * 1000).toFixed(1)} ms ≈{' '}
                  {Number.isFinite(preview.hz) ? preview.hz.toFixed(0) : '—'} Hz
                  {preview.channel.skipped > 0
                    ? ` · ${preview.channel.skipped} righe scartate`
                    : ''}
                </ThemedText>
              )}
              {preview && preview.magnitudeG < 0.3 && (
                <ThemedText type="small" themeColor="warning">
                  Modulo troppo basso: sembra accelerazione senza gravità. Serve
                  l&apos;accelerazione grezza (con gravità), altrimenti l&apos;atteggiamento non
                  è stimabile.
                </ThemedText>
              )}
            </ThemedView>
          )}

          {error && (
            <ThemedText type="small" themeColor="warning">
              {error}
            </ThemedText>
          )}
          {busy && (
            <ThemedText type="small" themeColor="textSecondary">
              {busy}
            </ThemedText>
          )}
        </ScrollView>

        <View style={styles.actions}>
          {!ready && (
            <PrimaryButton
              label={files.length === 0 ? 'Scegli file' : 'Aggiungi secondo file'}
              disabled={busy !== null}
              onPress={() => void pickFile()}
            />
          )}
          {ready && (
            <PrimaryButton
              label="Salva sessione importata"
              disabled={busy !== null}
              onPress={save}
            />
          )}
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

function shouldShowChannel(files: LoadedCsv[], index: number, kind: 'accel' | 'gyro'): boolean {
  const file = files[index];
  if (isComplete(file[kind])) {
    return true;
  }
  return !files.some((other, otherIndex) => otherIndex !== index && isComplete(other[kind]));
}

function norm(vector: [number, number, number]): number {
  return Math.sqrt(vector[0] ** 2 + vector[1] ** 2 + vector[2] ** 2);
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

function ColumnField({
  label,
  file,
  fileIndex,
  field,
  value,
  expanded,
  onToggle,
  onSelect,
}: {
  label: string;
  file: LoadedCsv;
  fileIndex: number;
  field: 'time';
  value: number | null;
  expanded: PickerTarget | null;
  onToggle: (target: PickerTarget | null) => void;
  onSelect: (target: PickerTarget, column: number | null) => void;
}) {
  const target: PickerTarget = { file: fileIndex, field };
  const isOpen = expanded?.file === fileIndex && expanded.field === field;
  return (
    <View style={styles.fieldBlock}>
      <View style={styles.fieldRow}>
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
        <Pressable
          onPress={() => onToggle(isOpen ? null : target)}
          hitSlop={8}
          accessibilityRole="button">
          <ThemedText type="small" themeColor={value === null ? 'warning' : 'tint'}>
            {value === null ? 'da scegliere' : columnOptions(file.table)[value]?.label}
          </ThemedText>
        </Pressable>
      </View>
      {isOpen && (
        <ChipRow
          options={columnOptions(file.table)}
          selected={value}
          onSelect={(index) => onSelect(target, index)}
          onClear={() => onSelect(target, null)}
        />
      )}
    </View>
  );
}

function ChannelFields({
  kind,
  file,
  fileIndex,
  expanded,
  onToggle,
  onSelect,
}: {
  kind: 'accel' | 'gyro';
  file: LoadedCsv;
  fileIndex: number;
  expanded: PickerTarget | null;
  onToggle: (target: PickerTarget | null) => void;
  onSelect: (target: PickerTarget, column: number | null) => void;
}) {
  const triple = file[kind];
  const complete = isComplete(triple);
  return (
    <View style={styles.channelBlock}>
      <ThemedText type="smallBold" themeColor={complete ? 'text' : 'warning'}>
        {kind === 'accel' ? 'Accelerometro' : 'Giroscopio'}
        {complete ? '' : ' · colonne da scegliere'}
      </ThemedText>
      {(['x', 'y', 'z'] as const).map((axis) => {
        const field = `${kind}-${axis}` as PickerTarget['field'];
        const target: PickerTarget = { file: fileIndex, field };
        const value = triple[axis];
        const isOpen = expanded?.file === fileIndex && expanded.field === field;
        return (
          <View key={axis} style={styles.fieldBlock}>
            <View style={styles.fieldRow}>
              <ThemedText type="small" themeColor="textSecondary">
                {axis.toUpperCase()}
              </ThemedText>
              <Pressable
                onPress={() => onToggle(isOpen ? null : target)}
                hitSlop={8}
                accessibilityRole="button">
                <ThemedText type="small" themeColor={value === null ? 'warning' : 'tint'}>
                  {value === null ? 'da scegliere' : columnOptions(file.table)[value]?.label}
                </ThemedText>
              </Pressable>
            </View>
            {isOpen && (
              <ChipRow
                options={columnOptions(file.table)}
                selected={value}
                onSelect={(index) => onSelect(target, index)}
                onClear={() => onSelect(target, null)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

function ChipRow({
  options,
  selected,
  onSelect,
  onClear,
}: {
  options: { index: number; label: string }[];
  selected: number | null;
  onSelect: (index: number) => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.chipRow}>
        <Pressable
          onPress={onClear}
          style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}>
          <ThemedText type="small" themeColor="textSecondary">
            nessuna
          </ThemedText>
        </Pressable>
        {options.map((option) => (
          <Pressable
            key={option.index}
            onPress={() => onSelect(option.index)}
            style={({ pressed }) => [
              styles.chip,
              option.index === selected && { borderColor: theme.tint },
              pressed && styles.chipPressed,
            ]}>
            <ThemedText type="small" themeColor={option.index === selected ? 'tint' : 'text'}>
              {option.label}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function Segmented({
  options,
  selected,
  onSelect,
}: {
  options: { value: string; label: string }[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const active = option.value === selected;
        return (
          <Pressable
            key={option.value}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.segment,
              active && { borderColor: theme.tint },
              pressed && styles.chipPressed,
            ]}>
            <ThemedText type="small" themeColor={active ? 'tint' : 'textSecondary'}>
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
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
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  cardTitle: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  channelBlock: {
    gap: Spacing.one,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.3)',
  },
  previewBlock: {
    gap: Spacing.half,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.3)',
  },
  fieldBlock: {
    gap: Spacing.one,
  },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  chip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.5)',
  },
  chipPressed: {
    opacity: 0.7,
  },
  segmented: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  segment: {
    flex: 1,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.5)',
    alignItems: 'center',
  },
  actions: {
    gap: Spacing.two,
  },
});
