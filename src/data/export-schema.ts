/**
 * Schema del JSON esportato da curve (schemaVersion 1).
 *
 * Lo stesso formato viene riletto dall'import: e' il "round-trip" richiesto
 * dalla Fase 4. Niente NaN: i valori non calcolabili sono null.
 */

import type { SessionDevice, SessionSource, SessionSummary, SessionTurn } from './session-types';

export const EXPORT_SCHEMA_VERSION = 1 as const;

export interface CurveExport {
  schemaVersion: typeof EXPORT_SCHEMA_VERSION;
  exportedAt: string;
  id: string;
  appVersion: string;
  source: SessionSource;
  device: SessionDevice;
  startedAt: string;
  endedAt: string | null;
  sampleRateHz: number;
  gps: boolean;
  calibration: null;
  thresholds: Record<string, unknown>;
  quality: 'high' | 'low';
  dataQuality: {
    gapPct: number | null;
    malformedLines: number;
    truncated: boolean;
    sampleCount: number;
  };
  summary: {
    durationS: number | null;
    rateHz: number | null;
    gapCount: number;
    gapDurationS: number | null;
    turns: number;
    leftTurns: number;
    rightTurns: number;
    carvingPercent: number | null;
    slipMeanDeg: number | null;
    edgeAngleMaxDeg: number | null;
    radiusMeanM: number | null;
    speedMeanKmh: number | null;
    loadPeakG: number | null;
    vibrationMeanG2: number | null;
  };
  turns: SessionTurn[];
}

export function sessionSummaryFromExport(data: CurveExport): SessionSummary {
  const summary = data.summary;
  return {
    samples: data.dataQuality.sampleCount,
    durationS: summary.durationS ?? 0,
    rateHz: summary.rateHz ?? 0,
    gapCount: summary.gapCount,
    gapDurationS: summary.gapDurationS ?? 0,
    gapPct: data.dataQuality.gapPct ?? 0,
    maxGapS: 0,
  };
}
