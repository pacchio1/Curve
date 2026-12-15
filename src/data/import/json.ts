/**
 * Round-trip del JSON esportato da curve.
 *
 * L'import ricostruisce meta + riepilogo + curve. I campioni grezzi non sono
 * nel JSON (sarebbero enormi): la sessione reimportata mostra il riepilogo
 * salvato, non ricalcola le metriche.
 */

import type { CurveExport } from '../export-schema';
import { sessionSummaryFromExport } from '../export-schema';
import type { SaveImportedSessionInput } from './save';
import type {
  SessionDevice,
  SessionMergeSummary,
  SessionTurn,
} from '../session-types';

export type ParseExportResult =
  | { ok: true; data: CurveExport }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeTurn(value: unknown, index: number): SessionTurn | null {
  if (!isRecord(value)) {
    return null;
  }
  if (value.side !== 'left' && value.side !== 'right') {
    return null;
  }
  return {
    index: typeof value.index === 'number' ? value.index : index + 1,
    side: value.side,
    tStart: numberOrNull(value.tStart),
    tEnd: numberOrNull(value.tEnd),
    apexT: numberOrNull(value.apexT),
    durationS: numberOrNull(value.durationS),
    turnAngleDeg: numberOrNull(value.turnAngleDeg),
    edgeAngleMeanDeg: numberOrNull(value.edgeAngleMeanDeg),
    edgeAngleMaxDeg: numberOrNull(value.edgeAngleMaxDeg),
    edgeChangeDegS: numberOrNull(value.edgeChangeDegS),
    slipApexDeg: numberOrNull(value.slipApexDeg),
    radiusM: numberOrNull(value.radiusM),
    loadApexG: numberOrNull(value.loadApexG),
    loadMaxG: numberOrNull(value.loadMaxG),
    vibrationG2: numberOrNull(value.vibrationG2),
    carving: value.carving === true,
  };
}

function normalizeMerge(value: unknown): SessionMergeSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  if (typeof value.otherSessionId !== 'string' || typeof value.matchedTurns !== 'number') {
    return null;
  }
  // Il resto viene dall'export della stessa app: si conserva cosi' com'e'.
  return value as unknown as SessionMergeSummary;
}

export function parseCurveExport(text: string): ParseExportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Il file non è JSON valido.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Il JSON non è un oggetto.' };
  }
  if (parsed.schemaVersion !== 1) {
    return { ok: false, error: 'Versione dello schema non supportata (attesa 1).' };
  }
  if (typeof parsed.startedAt !== 'string' || !isRecord(parsed.summary) || !isRecord(parsed.dataQuality)) {
    return { ok: false, error: 'Mancano i campi obbligatori (startedAt, summary, dataQuality).' };
  }
  if (!Array.isArray(parsed.turns)) {
    return { ok: false, error: 'Campo "turns" assente o non è una lista.' };
  }

  const turns = parsed.turns
    .map((turn, index) => normalizeTurn(turn, index))
    .filter((turn): turn is SessionTurn => turn !== null);

  const data: CurveExport = {
    schemaVersion: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    id: typeof parsed.id === 'string' ? parsed.id : 'import',
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : '0.0.0',
    source: parsed.source === 'csv' || parsed.source === 'sensorlogger' || parsed.source === 'phyphox' || parsed.source === 'live' ? parsed.source : 'live',
    device: isRecord(parsed.device)
      ? {
          model: typeof parsed.device.model === 'string' ? parsed.device.model : null,
          osVersion: typeof parsed.device.osVersion === 'string' ? parsed.device.osVersion : null,
          role:
            parsed.device.role === 'left' || parsed.device.role === 'right' || parsed.device.role === 'single'
              ? parsed.device.role
              : 'single',
        }
      : { model: null, osVersion: null, role: 'single' },
    startedAt: parsed.startedAt,
    endedAt: typeof parsed.endedAt === 'string' ? parsed.endedAt : null,
    title: typeof parsed.title === 'string' ? parsed.title : null,
    kind: parsed.kind === 'merged' ? 'merged' : 'single',
    merge: normalizeMerge(parsed.merge),
    sampleRateHz: typeof parsed.sampleRateHz === 'number' ? parsed.sampleRateHz : 100,
    gps: parsed.gps === true,
    calibration: null,
    thresholds: isRecord(parsed.thresholds) ? parsed.thresholds : {},
    quality: parsed.quality === 'high' ? 'high' : 'low',
    dataQuality: {
      gapPct: numberOrNull(parsed.dataQuality.gapPct),
      malformedLines:
        typeof parsed.dataQuality.malformedLines === 'number' ? parsed.dataQuality.malformedLines : 0,
      truncated: parsed.dataQuality.truncated === true,
      sampleCount:
        typeof parsed.dataQuality.sampleCount === 'number' ? parsed.dataQuality.sampleCount : 0,
    },
    summary: {
      durationS: numberOrNull(parsed.summary.durationS),
      rateHz: numberOrNull(parsed.summary.rateHz),
      gapCount: typeof parsed.summary.gapCount === 'number' ? parsed.summary.gapCount : 0,
      gapDurationS: numberOrNull(parsed.summary.gapDurationS),
      turns: typeof parsed.summary.turns === 'number' ? parsed.summary.turns : turns.length,
      leftTurns:
        typeof parsed.summary.leftTurns === 'number'
          ? parsed.summary.leftTurns
          : turns.filter((turn) => turn.side === 'left').length,
      rightTurns:
        typeof parsed.summary.rightTurns === 'number'
          ? parsed.summary.rightTurns
          : turns.filter((turn) => turn.side === 'right').length,
      carvingPercent: numberOrNull(parsed.summary.carvingPercent),
      slipMeanDeg: numberOrNull(parsed.summary.slipMeanDeg),
      edgeAngleMaxDeg: numberOrNull(parsed.summary.edgeAngleMaxDeg),
      radiusMeanM: numberOrNull(parsed.summary.radiusMeanM),
      speedMeanKmh: numberOrNull(parsed.summary.speedMeanKmh),
      loadPeakG: numberOrNull(parsed.summary.loadPeakG),
      vibrationMeanG2: numberOrNull(parsed.summary.vibrationMeanG2),
    },
    turns,
  };

  return { ok: true, data };
}

/**
 * Prepara il salvataggio di un JSON importato. `fallbackDevice` serve solo se
 * il file non contiene il dispositivo (export di versioni precedenti).
 */
export function saveInputFromExport(
  data: CurveExport,
  appVersion: string,
  fallbackDevice: SessionDevice
): SaveImportedSessionInput {
  return {
    appVersion,
    source: data.source,
    device: data.device.model ? data.device : fallbackDevice,
    startedAt: data.startedAt,
    endedAt: data.endedAt,
    targetRateHz: data.sampleRateHz > 0 ? data.sampleRateHz : 100,
    gps: data.gps,
    summary: sessionSummaryFromExport(data),
    turns: data.turns,
    title: data.title ?? null,
    kind: data.kind ?? 'single',
    merge: data.merge ?? null,
  };
}

/** Riepilogo leggibile per la UI prima di salvare. */
export function describeExport(data: CurveExport): string {
  const turns = data.turns.length;
  const duration = data.summary.durationS;
  const minutes = duration ? `${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}` : '—';
  return `${turns} curve · ${minutes} · ${data.sampleRateHz} Hz`;
}

