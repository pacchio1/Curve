/**
 * Tipi dello storage delle sessioni (schema versionato, vedi test.md §7).
 *
 * Questi tipi descrivono il file `meta.json` di ogni sessione; i campioni
 * grezzi stanno in `raw.ndjson` (una riga per campione) e il GPS in `gps.ndjson`.
 */

import type { RecordedSample } from '@/sensors/recorder';

export const SCHEMA_VERSION = 1 as const;

export type SessionSource = 'live' | 'csv' | 'sensorlogger' | 'phyphox';
export type SessionStatus = 'recording' | 'complete' | 'interrupted';
export type DeviceRole = 'left' | 'right' | 'single';

export interface SessionSummary {
  /** Campioni IMU validi. */
  samples: number;
  /** Durata effettiva della registrazione, in secondi. */
  durationS: number;
  /** Rate medio, in Hz. */
  rateHz: number;
  gapCount: number;
  gapDurationS: number;
  /** Percentuale del tempo dentro un buco. */
  gapPct: number;
  maxGapS: number;
}

export interface SessionDevice {
  model: string | null;
  osVersion: string | null;
  role: DeviceRole;
}

export interface SessionMeta {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  appVersion: string;
  source: SessionSource;
  device: SessionDevice;
  startedAt: string;
  endedAt: string | null;
  status: SessionStatus;
  targetRateHz: number;
  gps: boolean;
  /** Calibrazione: popolata in Fase 4. */
  calibration: null;
  syncMarkers: { t: number; note: string }[];
  summary: SessionSummary | null;
  turns: unknown[];
}

export interface CreateSessionInput {
  appVersion: string;
  device: SessionDevice;
  targetRateHz: number;
  gps: boolean;
}

export type { RecordedSample };
