/**
 * Serializzazione delle metriche: funzioni pure condivise da export, import
 * e schermata sessione. Nessun import Expo/RN: si testano in Node.
 */

import type { StoredAnalysis } from './analyze-session';
import type { SessionTurn } from './session-types';

/** Arrotonda; null per NaN/Infinity (JSON non ha NaN). */
export function round(value: number, digits = 3): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function mean(values: number[]): number {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;
}

export function maxAbs(values: number[]): number {
  return values.length > 0 ? Math.max(...values.map((value) => Math.abs(value))) : NaN;
}

export interface TurnStats {
  turnCount: number;
  leftTurns: number;
  rightTurns: number;
  carvingPercent: number;
  slipMeanDeg: number;
  edgeAngleMaxDeg: number;
  radiusMeanM: number;
  loadPeakG: number;
  vibrationMeanG2: number;
}

/**
 * Statistiche aggregate delle curve serializzate.
 *
 * Stesse regole del motore live (summarizeSession): il carving si calcola
 * solo sulle curve con slip misurabile (senza GPS e' n/d, non 0%) e lo slip
 * medio e' la media dei moduli (una frenata non compensa una derapata).
 */
export function turnStats(turns: readonly SessionTurn[]): TurnStats {
  const pick = (field: (turn: SessionTurn) => number | null): number[] =>
    turns.map(field).filter((value): value is number => value !== null && Number.isFinite(value));
  const measured = turns.filter(
    (turn) => turn.slipApexDeg !== null && Number.isFinite(turn.slipApexDeg)
  );
  const carving = measured.filter((turn) => turn.carving).length;
  const edgeValues = pick((turn) => turn.edgeAngleMaxDeg);
  return {
    turnCount: turns.length,
    leftTurns: turns.filter((turn) => turn.side === 'left').length,
    rightTurns: turns.filter((turn) => turn.side === 'right').length,
    carvingPercent: measured.length > 0 ? (100 * carving) / measured.length : NaN,
    slipMeanDeg: mean(pick((turn) => turn.slipApexDeg).map((value) => Math.abs(value))),
    edgeAngleMaxDeg: edgeValues.length > 0 ? Math.max(...edgeValues) : NaN,
    radiusMeanM: mean(pick((turn) => turn.radiusM)),
    loadPeakG: maxAbs(pick((turn) => turn.loadMaxG ?? turn.loadApexG)),
    vibrationMeanG2: mean(pick((turn) => turn.vibrationG2)),
  };
}

/** Converte le metriche calcolate nel formato serializzato (null per NaN). */
export function turnsToSessionTurns(analysis: StoredAnalysis): SessionTurn[] {
  return analysis.metrics.turns.map((turn, index) => {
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
      loadMaxG: round(turn.loadMaxG, 3),
      vibrationG2: round(turn.vibrationG2, 5),
      carving: turn.carving,
    };
  });
}
