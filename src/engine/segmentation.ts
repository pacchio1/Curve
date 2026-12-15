/**
 * Segmentazione delle curve dallo yaw rate (velocita' angolare attorno a Z mondo).
 *
 * Macchina a stati con isteresi:
 *   FUORI --(|yaw| > enter)--> DENTRO --(|yaw| < exit)--> FUORI
 * Le curve piu' corte di minDurationS o ruotate meno di minTurnAngleDeg vengono
 * scartate; due archi separati da una pausa breve vengono fusi.
 */

import type { Thresholds, Turn, TurnSide } from './types';

export interface SegmentOptions {
  enterRadS: number;
  exitRadS: number;
  minDurationS: number;
  minAngleDeg: number;
  mergeGapS: number;
}

export function segmentOptionsFromThresholds(t: Thresholds): SegmentOptions {
  return {
    enterRadS: t.yawEnterRadS,
    exitRadS: t.yawExitRadS,
    minDurationS: t.minTurnDurationS,
    minAngleDeg: t.minTurnAngleDeg,
    mergeGapS: t.mergeGapS,
  };
}

/**
 * @param t       timestamp in secondi (crescenti)
 * @param yawRate yaw rate in rad/s (positivo = antiorario visto da sopra)
 */
export function segmentTurns(
  t: readonly number[],
  yawRate: readonly number[],
  opts: SegmentOptions,
): Turn[] {
  const n = Math.min(t.length, yawRate.length);
  const raw: { start: number; end: number; side: TurnSide; angle: number }[] = [];

  let inTurn = false;
  let start = 0;
  let side: TurnSide = 'right';
  let angle = 0;

  // Un buco piu' lungo di cosi' chiude la curva: l'integrale dello yaw non deve
  // attraversare una pausa o un'interruzione dei sensori (creerebbe angoli e
  // durate fantasma). Gli archi dello stesso lato entro mergeGapS vengono
  // comunque rifusi sotto.
  const gapSplitS = Math.max(0.5, opts.mergeGapS);

  for (let i = 0; i < n; i++) {
    const y = yawRate[i];
    const dt = i === 0 ? 0 : t[i] - t[i - 1];

    if (inTurn && dt > gapSplitS) {
      raw.push({ start, end: i - 1, side, angle });
      inTurn = false;
      angle = 0;
    }

    if (!inTurn) {
      if (Math.abs(y) > opts.enterRadS) {
        inTurn = true;
        start = i;
        side = y > 0 ? 'left' : 'right';
        angle = 0;
      }
    } else {
      const sign = side === 'left' ? 1 : -1;
      const opposite = Math.sign(y) !== 0 && Math.sign(y) !== sign;
      if (opposite && Math.abs(y) > opts.enterRadS) {
        // Cambio di lato senza passare da |yaw| < exit (transizione diretta):
        // chiudi la curva precedente e aprine una nuova dell'altro lato.
        raw.push({ start, end: i - 1, side, angle });
        start = i;
        side = y > 0 ? 'left' : 'right';
        angle = 0;
      } else if (Math.abs(y) < opts.exitRadS) {
        raw.push({ start, end: i, side, angle });
        inTurn = false;
      } else if (!opposite) {
        angle += Math.abs(y) * dt;
      }
    }
  }
  if (inTurn) {
    raw.push({ start, end: n - 1, side, angle });
  }

  // Fonde archi consecutivi dello stesso lato separati da una pausa breve.
  const merged: typeof raw = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && last.side === r.side && t[r.start] - t[last.end] <= opts.mergeGapS) {
      last.end = r.end;
      last.angle += r.angle;
    } else {
      merged.push({ ...r });
    }
  }

  // Filtra per durata e angolo, poi trova l'apice.
  const turns: Turn[] = [];
  for (const r of merged) {
    const durationS = t[r.end] - t[r.start];
    const turnAngleDeg = (r.angle * 180) / Math.PI;
    if (durationS < opts.minDurationS || turnAngleDeg < opts.minAngleDeg) {
      continue;
    }
    let apex = r.start;
    for (let i = r.start; i <= r.end; i++) {
      if (Math.abs(yawRate[i]) > Math.abs(yawRate[apex])) {
        apex = i;
      }
    }
    turns.push({
      startIndex: r.start,
      endIndex: r.end,
      apexIndex: apex,
      side: r.side,
      durationS,
      turnAngleDeg,
    });
  }
  return turns;
}
