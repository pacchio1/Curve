/**
 * Analisi di una sessione salvata: unisce meta.json, raw.ndjson e gps.ndjson
 * e chiama il pipeline puro del motore.
 */

import { analyzeSession, type SessionAnalysis } from '@/engine';

import { readGpsPoints, readRawSamples } from './raw';
import type { SessionMeta } from './session-types';

export interface StoredAnalysis extends SessionAnalysis {
  /** Righe del file grezzo scartate perche' invalide. */
  malformedLines: number;
  /** Vero se la sessione supera il limite di campioni letti. */
  truncated: boolean;
  /** Campioni grezzi presenti nel file. */
  sampleCount: number;
}

export function analyzeStoredSession(meta: SessionMeta): StoredAnalysis {
  const raw = readRawSamples(meta.id);
  const startedAtMs = Date.parse(meta.startedAt);
  const gps =
    meta.gps && Number.isFinite(startedAtMs) && startedAtMs > 0
      ? readGpsPoints(meta.id)
      : [];

  const analysis = analyzeSession(
    raw.samples.map((sample) => ({ t: sample.t, accel: sample.a, gyro: sample.g })),
    {
      fs: meta.targetRateHz,
      startedAtMs: Number.isFinite(startedAtMs) && startedAtMs > 0 ? startedAtMs : undefined,
      pauses: meta.pauses,
      gps,
    }
  );

  return {
    ...analysis,
    malformedLines: raw.malformed,
    truncated: raw.truncated,
    sampleCount: raw.samples.length,
  };
}
