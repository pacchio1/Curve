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
  /**
   * Velocita' media in movimento (km/h) dall'export originale. Solo per le
   * sessioni importate da JSON: le live la ricalcolano dai campioni grezzi.
   * Assente/null = non disponibile (non va confusa con 0 km/h).
   */
  speedMeanKmh?: number | null;
}

export interface SessionDevice {
  model: string | null;
  osVersion: string | null;
  role: DeviceRole;
}

/**
 * Curva nel formato esportato/importato. I campi non calcolabili sono null
 * (JSON non ha NaN), cosi' il round-trip JSON e' fedele.
 */
export interface SessionTurn {
  index: number;
  side: 'left' | 'right';
  tStart: number | null;
  tEnd: number | null;
  apexT: number | null;
  durationS: number | null;
  turnAngleDeg: number | null;
  edgeAngleMeanDeg: number | null;
  edgeAngleMaxDeg: number | null;
  edgeChangeDegS: number | null;
  slipApexDeg: number | null;
  radiusM: number | null;
  loadApexG: number | null;
  loadMaxG: number | null;
  vibrationG2: number | null;
  carving: boolean;
}

/** Curva abbinata Sx+Dx nel formato salvato (null = non calcolabile). */
export interface SessionMatchedTurn {
  side: 'left' | 'right';
  apexS: number | null;
  lagS: number | null;
  edgeLeftDeg: number | null;
  edgeRightDeg: number | null;
  edgeDiffDeg: number | null;
  loadLeftG: number | null;
  loadRightG: number | null;
  outerLoadG: number | null;
  innerLoadG: number | null;
  loadRatio: number | null;
  durationLeftS: number | null;
  durationRightS: number | null;
  sideAgreement: boolean;
}

/** Curva vista da una sola gamba, salvata quando l'unione e' parziale. */
export interface SessionUnmatchedTurn {
  leg: 'left' | 'right';
  side: 'left' | 'right';
  apexS: number | null;
  durationS: number | null;
  edgeAngleMaxDeg: number | null;
  loadApexG: number | null;
}

/** Esito dell'unione di due gambe, salvato nella sessione corrente. */
export interface SessionMergeSummary {
  /** Sessione dell'altra gamba usata per l'unione. */
  otherSessionId: string;
  quality: 'high' | 'low';
  matchRatePct: number | null;
  sideAgreementPct: number | null;
  edgeDiffMeanDeg: number | null;
  edgeDiffMaxDeg: number | null;
  loadRatioMean: number | null;
  durationDiffMeanS: number | null;
  matchedTurns: number;
  /** Sessioni sorgente delle due gambe (per sapere cosa e' stato unito). */
  leftSessionId?: string | null;
  rightSessionId?: string | null;
  leftTurnCount?: number | null;
  rightTurnCount?: number | null;
  unmatchedLeftCount?: number | null;
  unmatchedRightCount?: number | null;
  /** Copertura delle due gambe, secondi (1 gamba puo' essersi interrotta). */
  leftCoverageS?: number | null;
  rightCoverageS?: number | null;
  overlapS?: number | null;
  /** Dettaglio curve abbinate: serve perche' la sessione unita resta da sola. */
  matches?: SessionMatchedTurn[];
  unmatched?: SessionUnmatchedTurn[];
  warnings: string[];
  savedAt: string;
}

export type SessionKind = 'single' | 'merged';

export interface SessionMeta {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  /** Nome mostrato in lista: per l'unione e' "Unione gambe Sx + Dx · data". */
  title?: string | null;
  /** 'merged' quando la sessione e' l'unione salvata di due gambe. */
  kind?: SessionKind;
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
  /** Pause della registrazione (secondi dall'inizio): escluse da buchi e rate. */
  pauses?: { startS: number; endS: number }[];
  /** Unione a due gambe salvata da questa sessione. */
  merge?: SessionMergeSummary | null;
  summary: SessionSummary | null;
  turns: SessionTurn[];
}

export interface CreateSessionInput {
  appVersion: string;
  device: SessionDevice;
  targetRateHz: number;
  gps: boolean;
  /** Default "live": l'import passa "csv" o "sensorlogger". */
  source?: SessionSource;
  /** Inizio sessione: per l'import e' il primo campione, non "adesso". */
  startedAt?: string;
  /** Per import di una sessione gia' unita: titolo e tipo si conservano. */
  title?: string | null;
  kind?: SessionKind;
  merge?: SessionMergeSummary | null;
}

export type { RecordedSample };
