/**
 * Lettura dei file grezzi di una sessione (NDJSON).
 *
 * Tollerante per costruzione: una riga malformata viene saltata e contata,
 * mai un crash. Il limite di righe evita di saturare la memoria su sessioni
 * lunghissime (100 Hz x 200k = ~33 minuti).
 */

import type { GpsPoint } from '@/engine';
import type { RecordedSample } from '@/sensors/recorder';

import { gpsFileUri, rawFileUri } from './session-store';
import { File } from 'expo-file-system';

export const MAX_RAW_SAMPLES = 200_000;

export interface RawParseResult {
  samples: RecordedSample[];
  /** Righe scartate perche' non valide. */
  malformed: number;
  /** Vero se il file supera il limite e la coda e' stata ignorata. */
  truncated: boolean;
}

function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((component) => typeof component === 'number' && Number.isFinite(component))
  );
}

export function parseRawNdjson(text: string, maxSamples = MAX_RAW_SAMPLES): RawParseResult {
  const samples: RecordedSample[] = [];
  let malformed = 0;
  let truncated = false;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    if (samples.length >= maxSamples) {
      truncated = true;
      break;
    }
    try {
      const parsed = JSON.parse(line) as { t?: unknown; a?: unknown; g?: unknown };
      if (typeof parsed.t !== 'number' || !Number.isFinite(parsed.t)) {
        malformed += 1;
        continue;
      }
      if (!isVec3(parsed.a) || !isVec3(parsed.g)) {
        malformed += 1;
        continue;
      }
      samples.push({ t: parsed.t, a: parsed.a, g: parsed.g });
    } catch {
      malformed += 1;
    }
  }

  return { samples, malformed, truncated };
}

function readTextSync(uri: string): string | null {
  try {
    const file = new File(uri);
    if (!file.exists) {
      return null;
    }
    return file.textSync();
  } catch (error) {
    console.warn('curve: lettura file fallita', error);
    return null;
  }
}

export function readRawSamples(id: string, maxSamples = MAX_RAW_SAMPLES): RawParseResult {
  const text = readTextSync(rawFileUri(id));
  if (text === null) {
    return { samples: [], malformed: 0, truncated: false };
  }
  return parseRawNdjson(text, maxSamples);
}

export function parseGpsNdjson(text: string): GpsPoint[] {
  const points: GpsPoint[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    try {
      const parsed = JSON.parse(line) as {
        t?: unknown;
        speed?: unknown;
        heading?: unknown;
        alt?: unknown;
        lat?: unknown;
        lon?: unknown;
        acc?: unknown;
      };
      if (typeof parsed.t !== 'number' || !Number.isFinite(parsed.t)) {
        continue;
      }
      points.push({
        tMs: parsed.t,
        speed: typeof parsed.speed === 'number' ? parsed.speed : null,
        heading: typeof parsed.heading === 'number' ? parsed.heading : null,
        altitude: typeof parsed.alt === 'number' ? parsed.alt : null,
        lat: typeof parsed.lat === 'number' ? parsed.lat : null,
        lon: typeof parsed.lon === 'number' ? parsed.lon : null,
        accuracy: typeof parsed.acc === 'number' ? parsed.acc : null,
      });
    } catch {
      // Riga GPS corrotta: la salta.
    }
  }
  return points;
}

export function readGpsPoints(id: string): GpsPoint[] {
  const text = readTextSync(gpsFileUri(id));
  return text === null ? [] : parseGpsNdjson(text);
}
