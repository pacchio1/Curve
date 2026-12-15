/**
 * Export di una sessione: JSON versionato, CSV delle curve, NDJSON grezzo.
 *
 * I file vengono scritti nella cache e passati allo share sheet di iOS.
 * Niente upload: l'utente sceglie dove mandarli (Files, Mail, messaggistica).
 */

import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { DEFAULT_THRESHOLDS, THRESHOLDS_CALIBRATED } from '@/engine';
import type { MergeResult } from '@/engine/merge';

import type { StoredAnalysis } from './analyze-session';
import {
  exportFileBaseName,
  mergedSessionTitle,
  sanitizeFileBaseName,
} from './session-display';
import {
  EXPORT_SCHEMA_VERSION as SCHEMA_VERSION,
  type CurveExport,
} from './export-schema';
import { round, turnStats, turnsToSessionTurns } from './serialize';
import type { SessionMeta, SessionTurn } from './session-types';

export const EXPORT_SCHEMA_VERSION = SCHEMA_VERSION;
export { turnStats as computeTurnStats, turnsToSessionTurns as serializeTurns } from './serialize';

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
 * Schema pensato per il round-trip (import) e per il merge v2.
 */
export function buildSessionExport(meta: SessionMeta, analysis: StoredAnalysis): CurveExport {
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
    title: meta.title ?? null,
    kind: meta.kind ?? 'single',
    merge: meta.merge ?? null,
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
      speedMeanKmh: round(metrics.speedMeanMps * 3.6, 1),
      loadPeakG: round(metrics.loadPeakG, 3),
      vibrationMeanG2: round(metrics.vibrationMeanG2, 5),
    },
    turns: turnsToSessionTurns(analysis),
  };
}

/**
 * JSON di una sessione senza campioni grezzi (import JSON): ricostruisce il
 * riepilogo dal meta salvato, cosi' export e re-import restano coerenti.
 */
export function buildStoredExport(meta: SessionMeta): CurveExport {
  const summary = meta.summary;
  const stats = turnStats(meta.turns);
  const durationS = summary?.durationS ?? 0;
  const rateHz = summary?.rateHz ?? 0;
  const gapPct = summary?.gapPct ?? 0;
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    id: meta.id,
    appVersion: meta.appVersion,
    source: meta.source,
    device: meta.device,
    startedAt: meta.startedAt,
    endedAt: meta.endedAt,
    title: meta.title ?? null,
    kind: meta.kind ?? 'single',
    merge: meta.merge ?? null,
    sampleRateHz: meta.targetRateHz,
    gps: meta.gps,
    calibration: meta.calibration,
    thresholds: {
      ...DEFAULT_THRESHOLDS,
      calibrated: THRESHOLDS_CALIBRATED,
    },
    quality: gapPct <= 10 && rateHz >= 80 ? 'high' : 'low',
    dataQuality: {
      gapPct: round(gapPct, 2),
      malformedLines: 0,
      truncated: false,
      sampleCount: summary?.samples ?? 0,
    },
    summary: {
      durationS: round(durationS, 2),
      rateHz: round(rateHz, 2),
      gapCount: summary?.gapCount ?? 0,
      gapDurationS: round(summary?.gapDurationS ?? NaN, 2),
      turns: stats.turnCount,
      leftTurns: stats.leftTurns,
      rightTurns: stats.rightTurns,
      carvingPercent: round(stats.carvingPercent, 1),
      slipMeanDeg: round(stats.slipMeanDeg, 2),
      edgeAngleMaxDeg: round(stats.edgeAngleMaxDeg, 2),
      radiusMeanM: round(stats.radiusMeanM, 2),
      speedMeanKmh: round(summary?.speedMeanKmh ?? NaN, 1),
      loadPeakG: round(stats.loadPeakG, 3),
      vibrationMeanG2: round(stats.vibrationMeanG2, 5),
    },
    turns: meta.turns,
  };
}

function csvCell(value: number | null, digits = 2): string {
  return value === null ? '' : value.toFixed(digits);
}

export function buildTurnsCsvFromTurns(meta: SessionMeta, turns: readonly SessionTurn[]): string {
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
    'loadMaxG',
    'vibrationG2',
    'carving',
  ].join(',');

  const rows = turns.map((turn, index) => [
    String(index + 1),
    turn.side,
    csvCell(turn.tStart),
    csvCell(turn.tEnd),
    csvCell(turn.durationS),
    csvCell(turn.turnAngleDeg, 1),
    csvCell(turn.edgeAngleMeanDeg),
    csvCell(turn.edgeAngleMaxDeg),
    csvCell(turn.edgeChangeDegS, 1),
    csvCell(turn.slipApexDeg),
    csvCell(turn.radiusM),
    csvCell(turn.loadApexG, 3),
    csvCell(turn.loadMaxG, 3),
    csvCell(turn.vibrationG2, 5),
    turn.carving ? 'true' : 'false',
  ].join(','));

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

export function shareSessionJson(
  meta: SessionMeta,
  analysis?: StoredAnalysis | null
): Promise<boolean> {
  const data =
    analysis && analysis.sampleCount > 0
      ? buildSessionExport(meta, analysis)
      : buildStoredExport(meta);
  const file = writeExportFile(`${exportFileBaseName(meta)}.json`, JSON.stringify(data, null, 2));
  return shareLocalFile(file, 'application/json', 'Esporta sessione JSON');
}

export function shareTurnsCsv(
  meta: SessionMeta,
  analysis?: StoredAnalysis | null
): Promise<boolean> {
  const turns =
    analysis && analysis.sampleCount > 0 ? turnsToSessionTurns(analysis) : meta.turns;
  const file = writeExportFile(
    `${exportFileBaseName(meta)}-curve.csv`,
    buildTurnsCsvFromTurns(meta, turns)
  );
  return shareLocalFile(file, 'text/csv', 'Esporta curve CSV');
}

export interface MergedLegsInput {
  left: SessionMeta;
  right: SessionMeta;
  result: MergeResult;
}

/** JSON dell'unione a due gambe: le due sessioni e le statistiche di simmetria. */
export function buildMergedLegsExport({ left, right, result }: MergedLegsInput) {
  const roundOrNull = (value: number, digits = 2) => round(value, digits);
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    kind: 'merged-legs',
    exportedAt: new Date().toISOString(),
    left: {
      id: left.id,
      startedAt: left.startedAt,
      device: left.device,
      summary: left.summary,
    },
    right: {
      id: right.id,
      startedAt: right.startedAt,
      device: right.device,
      summary: right.summary,
    },
    result: {
      quality: result.quality,
      matchRatePct: roundOrNull(result.matchRatePct, 1),
      coveragePct: roundOrNull(result.coveragePct, 1),
      sideAgreementPct: roundOrNull(result.sideAgreementPct, 1),
      edgeDiffMeanDeg: roundOrNull(result.edgeDiffMeanDeg),
      edgeDiffMaxDeg: roundOrNull(result.edgeDiffMaxDeg),
      loadRatioMean: roundOrNull(result.loadRatioMean),
      durationDiffMeanS: roundOrNull(result.durationDiffMeanS),
      leftTurnCount: result.leftTurnCount,
      rightTurnCount: result.rightTurnCount,
      leftCoverageS: roundOrNull(result.leftCoverageS),
      rightCoverageS: roundOrNull(result.rightCoverageS),
      overlapS: roundOrNull(result.overlapS),
      warnings: result.warnings,
    },
    unmatchedLeft: result.unmatchedLeft.map((turn) => ({
      side: turn.side,
      apexS: roundOrNull(turn.apexS),
      durationS: roundOrNull(turn.durationS),
      edgeAngleMaxDeg: roundOrNull(turn.edgeAngleMaxDeg),
      loadApexG: roundOrNull(turn.loadApexG, 3),
    })),
    unmatchedRight: result.unmatchedRight.map((turn) => ({
      side: turn.side,
      apexS: roundOrNull(turn.apexS),
      durationS: roundOrNull(turn.durationS),
      edgeAngleMaxDeg: roundOrNull(turn.edgeAngleMaxDeg),
      loadApexG: roundOrNull(turn.loadApexG, 3),
    })),
    turns: result.matches.map((match, index) => ({
      index: index + 1,
      side: match.side,
      apexS: roundOrNull(match.apexS),
      lagS: roundOrNull(match.lagS, 3),
      edgeLeftDeg: roundOrNull(match.edgeLeftDeg),
      edgeRightDeg: roundOrNull(match.edgeRightDeg),
      edgeDiffDeg: roundOrNull(match.edgeDiffDeg),
      loadLeftG: roundOrNull(match.loadLeftG, 3),
      loadRightG: roundOrNull(match.loadRightG, 3),
      outerLoadG: roundOrNull(match.outerLoadG, 3),
      innerLoadG: roundOrNull(match.innerLoadG, 3),
      loadRatio: roundOrNull(match.loadRatio),
    })),
  };
}

export function shareMergedLegs(input: MergedLegsInput): Promise<boolean> {
  const earliestStartedAt =
    input.left.startedAt <= input.right.startedAt ? input.left.startedAt : input.right.startedAt;
  const file = writeExportFile(
    `${sanitizeFileBaseName(mergedSessionTitle(earliestStartedAt))}.json`,
    JSON.stringify(buildMergedLegsExport(input), null, 2)
  );
  return shareLocalFile(file, 'application/json', 'Esporta unione gambe');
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
