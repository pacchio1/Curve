/**
 * Metriche per curva e per sessione.
 *
 * Convenzioni:
 * - mondo: Z up, X lungo la direzione di moto dopo la calibrazione;
 * - a_c = accelerazione lineare orizzontale (gravita' rimossa);
 * - slip = 90 - angolo(velocita', a_c): 0 = carve puro, 90 = derapata pura;
 * - carico = componente dell'accelerazione lineare lungo l'asse della gamba (femore);
 * - vibrazione = potenza della banda 20-45 Hz (richiede fs >= 100 Hz).
 */

import { bandPower, nanMax, nanMean } from './filters';
import { vAngleDeg, vDot, vHorizontal, vNormalize } from './math';
import type {
  SessionMetrics,
  Thresholds,
  Turn,
  TurnMetrics,
  Vec3,
} from './types';

/** Angolo tra la normale dello sci e la verticale, in gradi (proxy femore). */
export function edgeAngleDeg(skiNormal: Vec3): number {
  return vAngleDeg(skiNormal, [0, 0, 1]);
}

/**
 * Slip all'apice: 90 - angolo tra direzione di moto e accelerazione centripeta.
 * @param velocityHeadingDeg direzione di moto in gradi nel frame mondo
 * @param accelWorld         accelerazione lineare nel frame mondo
 */
export function slipAngleDeg(velocityHeadingDeg: number, accelWorld: Vec3): number {
  const h = (velocityHeadingDeg * Math.PI) / 180;
  const heading: Vec3 = [Math.cos(h), Math.sin(h), 0];
  const ac = vHorizontal(accelWorld);
  if (Math.hypot(ac[0], ac[1]) < 1e-6) {
    return NaN;
  }
  return 90 - vAngleDeg(heading, ac);
}

/** Raggio della curva in metri: r = v / |yaw rate|. */
export function turnRadiusM(speedMps: number, yawRateRadS: number): number {
  const w = Math.abs(yawRateRadS);
  if (speedMps <= 0 || w < 1e-6) {
    return NaN;
  }
  return speedMps / w;
}

/** Carico lungo un asse (per esempio la gamba), in g, gravita' esclusa. */
export function loadAlongAxisG(linearAccel: Vec3, axis: Vec3): number {
  return vDot(linearAccel, vNormalize(axis));
}

export interface TurnInputs {
  turn: Turn;
  t: readonly number[];
  yawRate: readonly number[];
  /** Accelerazione lineare (gravita' rimossa) nel frame mondo. */
  linearAccelWorld: readonly Vec3[];
  /** Normale dello sci nel frame mondo (proxy: asse del telefono calibrato). */
  skiNormalWorld: readonly Vec3[];
  /** Asse della gamba (femore) nel frame mondo. */
  legAxisWorld: readonly Vec3[];
  /** Accelerazione grezza in g per la banda di vibrazione (magnitudine). */
  accelMagnitudeG: readonly number[];
  /** Velocita' in m/s, opzionale (GPS). */
  speedMps?: readonly number[];
  /** Heading di moto in gradi nel frame mondo, opzionale (GPS). */
  headingDeg?: readonly number[];
  fs: number;
  thresholds: Thresholds;
}

/** Calcola le metriche di una curva. I campi senza dato sono NaN. */
export function summarizeTurn(input: TurnInputs): TurnMetrics {
  const { turn, t, yawRate, linearAccelWorld, skiNormalWorld, legAxisWorld } = input;
  const { startIndex, endIndex, apexIndex } = turn;

  const edge: number[] = [];
  const load: number[] = [];
  for (let i = startIndex; i <= endIndex; i++) {
    edge.push(edgeAngleDeg(skiNormalWorld[i]));
    load.push(loadAlongAxisG(linearAccelWorld[i], legAxisWorld[i]));
  }

  let edgeChange = 0;
  for (let i = 1; i <= endIndex - startIndex; i++) {
    const dt = t[startIndex + i] - t[startIndex + i - 1];
    if (dt > 0) {
      edgeChange = Math.max(edgeChange, Math.abs(edge[i] - edge[i - 1]) / dt);
    }
  }

  const apexAccel = linearAccelWorld[apexIndex];
  const apexSpeed = input.speedMps?.[apexIndex] ?? NaN;
  const apexHeading = input.headingDeg?.[apexIndex] ?? NaN;
  const slip = Number.isFinite(apexHeading)
    ? slipAngleDeg(apexHeading, apexAccel)
    : slipAngleDeg(0, apexAccel); // senza GPS: X mondo = direzione di moto (calibrata)
  const radius = turnRadiusM(apexSpeed, yawRate[apexIndex]);

  const vibration = bandPower(
    input.accelMagnitudeG.slice(startIndex, endIndex + 1),
    input.fs,
    20,
    45,
  );

  const carving = Number.isFinite(slip) && slip <= input.thresholds.slipMaxDeg;

  return {
    side: turn.side,
    durationS: turn.durationS,
    turnAngleDeg: turn.turnAngleDeg,
    edgeAngleMeanDeg: nanMean(edge),
    edgeAngleMaxDeg: nanMax(edge),
    edgeChangeDegS: edgeChange,
    slipApexDeg: slip,
    radiusM: radius,
    loadApexG: load[apexIndex - startIndex] ?? NaN,
    vibrationG2: vibration,
    carving,
  };
}

export function summarizeSession(
  durationS: number,
  rateHz: number,
  gapCount: number,
  gapDurationS: number,
  turns: TurnMetrics[],
  speedMeanMps = NaN,
): SessionMetrics {
  const carving = turns.filter((x) => x.carving).length;
  return {
    durationS,
    rateHz,
    gapCount,
    gapDurationS,
    turnCount: turns.length,
    leftTurns: turns.filter((x) => x.side === 'left').length,
    rightTurns: turns.filter((x) => x.side === 'right').length,
    carvingPercent: turns.length > 0 ? (100 * carving) / turns.length : 0,
    slipMeanDeg: nanMean(turns.map((x) => x.slipApexDeg)),
    edgeAngleMaxDeg: nanMax(turns.map((x) => x.edgeAngleMaxDeg)),
    radiusMeanM: nanMean(turns.map((x) => x.radiusM)),
    speedMeanMps,
    loadPeakG: nanMax(turns.map((x) => Math.abs(x.loadApexG))),
    vibrationMeanG2: nanMean(turns.map((x) => x.vibrationG2)),
    turns,
  };
}
