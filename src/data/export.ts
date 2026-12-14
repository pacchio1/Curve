/**
 * Export di una sessione: JSON versionato, CSV delle curve, NDJSON grezzo.
 *
 * I file vengono scritti nella cache e passati allo share sheet di iOS.
 * Niente upload: l'utente sceglie dove mandarli (Files, Mail, messaggistica).
 */

import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { DEFAULT_THRESHOLDS, THRESHOLDS_CALIBRATED } from '@/engine';

import type { StoredAnalysis } from './analyze-session';
import type { SessionMeta } from './session-types';

export const EXPORT_SCHEMA_VERSION = 1;

function round(value: number, digits = 3): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function exportDirectory(): Directory {
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function writeExportFile(name: string, content: string): File {
  const file = new File(exportDirectory(), name);
  if (!file.exists) {
    file.create({ intermediates: true });
  }
  file.write(content);
  return file;
}

/**
 * JSON completo della sessione: meta + riepilogo + curve con tempi.
 * Schema pensato per il round-trip (import futuro) e per il merge v2.
 */
export function buildSessionExport(meta: SessionMeta, analysis: StoredAnalysis) {
  const { metrics } = analysis;
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    id: meta.id,
    appVersion: meta.appVersion,
    source: meta.source,
    device: meta.device,
    startedAt: meta.startedAt,
    endedAt: meta.endedAt,
    sampleRateHz: meta.targetRateHz,
    gps: meta.gps,
    calibration: meta.calibration,
    thresholds: {
      ...DEFAULT_THRESHOLDS,
      calibrated: THRESHOLDS_CALIBRATED,
    },
    quality: analysis.quality,
    dataQuality: {
      gapPct: round(analysis.gapPct, 2),
      malformedLines: analysis.malformedLines,
      truncated: analysis.truncated,
      sampleCount: analysis.sampleCount,
    },
    summary: {
      durationS: round(metrics.durationS, 2),
      rateHz: round(metrics.rateHz, 2),
      gapCount: metrics.gapCount,
      gapDurationS: round(metrics.gapDurationS, 2),
      turns: metrics.turnCount,
      leftTurns: metrics.leftTurns,
      rightTurns: metrics.rightTurns,
      carvingPercent: round(metrics.carvingPercent, 1),
      slipMeanDeg: round(metrics.slipMeanDeg, 2),
      edgeAngleMaxDeg: round(metrics.edgeAngleMaxDeg, 2),
      radiusMeanM: round(metrics.radiusMeanM, 2),
      loadPeakG: round(metrics.loadPeakG, 3),
      vibrationMeanG2: round(metrics.vibrationMeanG2, 5),
    },
    turns: metrics.turns.map((turn, index) => {
      const window = analysis.turnWindows[index];
      return {
        index: index + 1,
        side: turn.side,
        tStart: round(window?.startS ?? NaN, 2),
        tEnd: round(window?.endS ?? NaN, 2),
        apexT: round(window?.apexS ?? NaN, 2),
        durationS: round(turn.durationS, 2),
        turnAngleDeg: round(turn.turnAngleDeg, 1),
        edgeAngleMeanDeg: round(turn.edgeAngleMeanDeg, 2),
        edgeAngleMaxDeg: round(turn.edgeAngleMaxDeg, 2),
        edgeChangeDegS: round(turn.edgeChangeDegS, 1),
        slipApexDeg: round(turn.slipApexDeg, 2),
        radiusM: round(turn.radiusM, 2),
        loadApexG: round(turn.loadApexG, 3),
        vibrationG2: round(turn.vibrationG2, 5),
        carving: turn.carving,
      };
    }),
  };
}

function csvCell(value: number | null, digits = 2): string {
  return value === null ? '' : value.toFixed(digits);
}

export function buildTurnsCsv(meta: SessionMeta, analysis: StoredAnalysis): string {
  const header = [
    'index',
    'side',
    'tStart',
    'tEnd',
    'durationS',
    'turnAngleDeg',
    'edgeMeanDeg',
    'edgeMaxDeg',
    'edgeChangeDegS',
    'slipApexDeg',
    'radiusM',
    'loadApexG',
    'vibrationG2',
    'carving',
  ].join(',');

  const rows = analysis.metrics.turns.map((turn, index) => {
    const window = analysis.turnWindows[index];
    return [
      String(index + 1),
      turn.side,
      csvCell(round(window?.startS ?? NaN, 2)),
      csvCell(round(window?.endS ?? NaN, 2)),
      csvCell(round(turn.durationS, 2)),
      csvCell(round(turn.turnAngleDeg, 1), 1),
      csvCell(round(turn.edgeAngleMeanDeg, 2)),
      csvCell(round(turn.edgeAngleMaxDeg, 2)),
      csvCell(round(turn.edgeChangeDegS, 1), 1),
      csvCell(round(turn.slipApexDeg, 2)),
      csvCell(round(turn.radiusM, 2)),
      csvCell(round(turn.loadApexG, 3), 3),
      csvCell(round(turn.vibrationG2, 5), 5),
      turn.carving ? 'true' : 'false',
    ].join(',');
  });

  return [`# curve session ${meta.id} ${meta.startedAt}`, header, ...rows].join('\n') + '\n';
}

async function shareLocalFile(
  file: File,
  mimeType: string,
  dialogTitle: string
): Promise<boolean> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return false;
  }
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
  return true;
}

export function shareSessionJson(meta: SessionMeta, analysis: StoredAnalysis): Promise<boolean> {
  const file = writeExportFile(
    `curve-${meta.id}.json`,
    JSON.stringify(buildSessionExport(meta, analysis), null, 2)
  );
  return shareLocalFile(file, 'application/json', 'Esporta sessione JSON');
}

export function shareTurnsCsv(meta: SessionMeta, analysis: StoredAnalysis): Promise<boolean> {
  const file = writeExportFile(`curve-${meta.id}-curve.csv`, buildTurnsCsv(meta, analysis));
  return shareLocalFile(file, 'text/csv', 'Esporta curve CSV');
}

/** Condivide il file grezzo: utile per analisi offline e per il merge a due telefoni. */
export function shareRawSession(meta: SessionMeta): Promise<boolean> {
  const source = new File(Paths.document, 'sessions', meta.id, 'raw.ndjson');
  if (!source.exists) {
    return Promise.resolve(false);
  }
  return shareLocalFile(
    source,
    'application/x-ndjson',
    'Esporta dati grezzi (NDJSON)'
  );
}
