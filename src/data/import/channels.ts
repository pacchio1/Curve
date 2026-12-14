/**
 * Estrazione dei canali (accelerometro, giroscopio) da una tabella CSV e fusione.
 *
 * Puro TypeScript, testabile in Node. Tutte le uscite sono normalizzate:
 * accelerazione in g (gravita' inclusa), giroscopio in rad/s, tempo in secondi.
 */

import type { RecordedSample } from '@/sensors/recorder';

import type { CsvMapping, CsvTable } from './csv';

export type AccelUnit = 'g' | 'mps2';
export type GyroUnit = 'rad' | 'deg';
export type TimeUnit = 'auto' | 's' | 'ms' | 'us';

export const GRAVITY = 9.80665;

export interface Channel {
  /** Tempi assoluti in secondi (stessa origine del file). */
  t: number[];
  /** Vettori nel frame del sensore (g per l'accel, rad/s per il giro). */
  v: [number, number, number][];
  /** Righe scartate per valori mancanti o non numerici. */
  skipped: number;
  /** Fattore applicato alla colonna tempo. */
  timeScale: number;
  /** Passo mediano dopo la normalizzazione, in secondi (NaN se < 2 campioni). */
  dtMedianS: number;
  /** Mediana del modulo del vettore, nelle unita' originali del file. */
  magnitudeMedian: number;
  /** Inizio come epoch ms se i tempi sembrano un orologio, altrimenti null. */
  epochStartMs: number | null;
}

export interface ExtractOptions {
  accelUnit?: AccelUnit;
  gyroUnit?: GyroUnit;
  timeUnit?: TimeUnit;
}

function median(values: number[]): number {
  if (values.length === 0) {
    return NaN;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function parseNumber(cell: string | undefined, delimiter: string): number {
  if (cell === undefined) {
    return NaN;
  }
  const trimmed = cell.trim();
  if (trimmed.length === 0) {
    return NaN;
  }
  // Con il punto e virgola la virgola decimale e' comune.
  const normalized = delimiter === ';' ? trimmed.replace(',', '.') : trimmed;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}

function inferTimeScale(samples: { t: number }[], forced: TimeUnit): number {
  if (forced !== 'auto') {
    return forced === 's' ? 1 : forced === 'ms' ? 1e-3 : 1e-6;
  }
  if (samples.length < 3) {
    return 1;
  }
  const diffs: number[] = [];
  for (let i = 1; i < Math.min(samples.length, 2000); i += 1) {
    const diff = samples[i].t - samples[i - 1].t;
    if (diff > 0) {
      diffs.push(diff);
    }
  }
  const dt = median(diffs);
  if (!Number.isFinite(dt) || dt <= 0) {
    return 1;
  }
  if (dt > 500) {
    return 1e-6;
  }
  if (dt > 0.5) {
    return 1e-3;
  }
  return 1;
}

/**
 * Estrae un canale dalla tabella. Restituisce null se il mapping non ha le
 * quattro colonne o se non resta nessun campione valido.
 */
export function extractChannel(
  table: CsvTable,
  mapping: CsvMapping,
  kind: 'accel' | 'gyro',
  options: ExtractOptions = {}
): Channel | null {
  const { time, x, y, z } = mapping;
  if (time === null || x === null || y === null || z === null) {
    return null;
  }

  let skipped = 0;
  const raw: { t: number; v: [number, number, number]; magnitude: number }[] = [];
  for (const row of table.rows) {
    const t = parseNumber(row[time], table.delimiter);
    const vx = parseNumber(row[x], table.delimiter);
    const vy = parseNumber(row[y], table.delimiter);
    const vz = parseNumber(row[z], table.delimiter);
    if (!Number.isFinite(t) || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) {
      skipped += 1;
      continue;
    }
    raw.push({
      t,
      v: [vx, vy, vz],
      magnitude: Math.sqrt(vx * vx + vy * vy + vz * vz),
    });
  }

  if (raw.length < 3) {
    return null;
  }

  const timeScale = inferTimeScale(raw, options.timeUnit ?? 'auto');
  const magnitudeMedian = median(raw.map((sample) => sample.magnitude));

  // Ordina per tempo e scarta duplicati/regressioni del clock.
  const sorted = raw
    .map((sample) => ({ t: sample.t * timeScale, v: sample.v }))
    .sort((a, b) => a.t - b.t);

  const t: number[] = [];
  const v: [number, number, number][] = [];
  for (const sample of sorted) {
    if (t.length > 0 && !(sample.t > t[t.length - 1])) {
      skipped += 1;
      continue;
    }
    t.push(sample.t);
    v.push(sample.v);
  }

  if (t.length < 3) {
    return null;
  }

  const diffs: number[] = [];
  for (let i = 1; i < Math.min(t.length, 2000); i += 1) {
    diffs.push(t[i] - t[i - 1]);
  }
  const dtMedianS = median(diffs);

  if (magnitudeMedian > 0) {
    if (kind === 'accel' && (options.accelUnit ?? 'g') === 'mps2') {
      for (const vector of v) {
        vector[0] /= GRAVITY;
        vector[1] /= GRAVITY;
        vector[2] /= GRAVITY;
      }
    }
    if (kind === 'gyro' && (options.gyroUnit ?? 'rad') === 'deg') {
      const factor = Math.PI / 180;
      for (const vector of v) {
        vector[0] *= factor;
        vector[1] *= factor;
        vector[2] *= factor;
      }
    }
  }

  const epochStartMs = t[0] > 1e8 ? t[0] * 1000 : null;

  return { t, v, skipped, timeScale, dtMedianS, magnitudeMedian, epochStartMs };
}

/** Suggerisce l'unita' dell'accelerazione dalla mediana del modulo. */
export function suggestAccelUnit(magnitudeMedian: number): AccelUnit | null {
  if (!Number.isFinite(magnitudeMedian)) {
    return null;
  }
  if (magnitudeMedian >= 5 && magnitudeMedian <= 15) {
    return 'mps2';
  }
  if (magnitudeMedian >= 0.4 && magnitudeMedian <= 2) {
    return 'g';
  }
  return null;
}

export interface MergeResult {
  samples: RecordedSample[];
  /** Campioni di accel senza giro corrispondente. */
  unmatched: number;
  /** Vero se i due canali avevano gli stessi timestamp (un solo file). */
  directPairing: boolean;
  /** Origine in epoch ms, se nota. */
  epochStartMs: number | null;
}

/**
 * Fonde accel e giro su una linea temporale comune.
 *
 * Se i timestamp coincidono (un solo CSV con entrambi i sensori) accoppia
 * direttamente; altrimenti interpola linearmente il giro sui tempi dell'accel.
 * I campioni senza giro entro `toleranceS` vengono scartati.
 */
export function mergeChannels(accel: Channel, gyro: Channel, toleranceS = 0.1): MergeResult {
  const directPairing =
    accel.t.length === gyro.t.length &&
    accel.t.every((value, index) => Math.abs(value - gyro.t[index]) < 1e-6);

  if (directPairing) {
    const samples: RecordedSample[] = accel.t.map((t, index) => ({
      t: t - accel.t[0],
      a: accel.v[index],
      g: gyro.v[index],
    }));
    return { samples, unmatched: 0, directPairing, epochStartMs: accel.epochStartMs };
  }

  const samples: RecordedSample[] = [];
  let unmatched = 0;
  let cursor = 0;

  for (let i = 0; i < accel.t.length; i += 1) {
    const time = accel.t[i];
    while (cursor < gyro.t.length - 2 && gyro.t[cursor + 1] <= time) {
      cursor += 1;
    }
    const a = gyro.t[cursor];
    const b = gyro.t[cursor + 1];

    let gyroValue: [number, number, number] | null = null;
    if (b !== undefined && time >= a && time <= b) {
      const span = b - a;
      const ratio = span > 0 ? (time - a) / span : 0;
      const first = gyro.v[cursor];
      const second = gyro.v[cursor + 1];
      gyroValue = [
        first[0] + (second[0] - first[0]) * ratio,
        first[1] + (second[1] - first[1]) * ratio,
        first[2] + (second[2] - first[2]) * ratio,
      ];
    } else if (Math.abs(time - a) <= toleranceS) {
      gyroValue = gyro.v[cursor];
    } else if (Math.abs(time - gyro.t[gyro.t.length - 1]) <= toleranceS) {
      gyroValue = gyro.v[gyro.t.length - 1];
    }

    if (gyroValue === null) {
      unmatched += 1;
      continue;
    }
    samples.push({ t: time - accel.t[0], a: accel.v[i], g: gyroValue });
  }

  return { samples, unmatched, directPairing, epochStartMs: accel.epochStartMs };
}
