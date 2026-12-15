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

/**
 * Angolo tra l'asse normale dello sci e la verticale, in gradi (proxy femore).
 * L'asse e' una retta: un telefono capovolto non e' "inclinato di 166 gradi",
 * quindi l'angolo viene ripiegato a [0, 90].
 */
export function edgeAngleDeg(skiNormal: Vec3): number {
  const angle = vAngleDeg(skiNormal, [0, 0, 1]);
  return angle > 90 ? 180 - angle : angle;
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

/** Carico lungo un asse (per esempio la gamba), in g. */
export function loadAlongAxisG(accelG: Vec3, axis: Vec3): number {
  return vDot(accelG, vNormalize(axis));
}

/** Raggio oltre il quale la stima e' implausibile (v/ω rumoroso): meglio NaN. */
export const MAX_PLAUSIBLE_RADIUS_M = 150;

/** Semi-ampiezza della finestra attorno all'apice per slip e velocita' media. */
export const SLIP_WINDOW_S = 0.25;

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
    // Forza specifica completa in g: accelerazione dinamica + gravita'. Il
    // carico lungo la gamba include il peso del corpo, non solo la spinta.
    const a = linearAccelWorld[i];
    load.push(loadAlongAxisG([a[0], a[1], a[2] + 1], legAxisWorld[i]));
  }
  const loadMaxG = nanMax(load.map((value) => Math.abs(value)));

  let edgeChange = 0;
  for (let i = 1; i <= endIndex - startIndex; i++) {
    const dt = t[startIndex + i] - t[startIndex + i - 1];
    if (dt > 0) {
      edgeChange = Math.max(edgeChange, Math.abs(edge[i] - edge[i - 1]) / dt);
    }
  }

  // Finestra attorno all'apice (±0.25 s): un singolo campione — soprattutto
  // con GPS interpolato — e' troppo rumoroso per slip e raggio.
  const apexTimeS = t[apexIndex];
  const windowIndexes: number[] = [];
  for (let i = startIndex; i <= endIndex; i++) {
    if (Math.abs(t[i] - apexTimeS) <= SLIP_WINDOW_S) {
      windowIndexes.push(i);
    }
  }
  if (windowIndexes.length === 0) {
    windowIndexes.push(apexIndex);
  }

  // Senza direzione di moto lo slip non e' definibile: il frame mondo ha uno
  // yaw arbitrario (nessuna calibrazione di montaggio), non assumiamo X = moto.
  const slips: number[] = [];
  const speeds: number[] = [];
  for (const i of windowIndexes) {
    const heading = input.headingDeg?.[i] ?? NaN;
    if (Number.isFinite(heading)) {
      slips.push(slipAngleDeg(heading, linearAccelWorld[i]));
    }
    const speed = input.speedMps?.[i] ?? NaN;
    if (Number.isFinite(speed) && speed >= input.thresholds.minSpeedMps) {
      speeds.push(speed);
    }
  }
  // Media dei moduli nella finestra: una frenata momentanea non deve
  // compensare una derapata nello stesso apice.
  const slip =
    slips.length > 0 ? nanMean(slips.map((value) => Math.abs(value))) : NaN;
  const meanSpeed =
    speeds.length > 0 ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length : NaN;
  const apexRadius = turnRadiusM(meanSpeed, yawRate[apexIndex]);
  const radius =
    Number.isFinite(apexRadius) && apexRadius <= MAX_PLAUSIBLE_RADIUS_M ? apexRadius : NaN;

  const vibration = bandPower(
    input.accelMagnitudeG.slice(startIndex, endIndex + 1),
    input.fs,
    20,
    45,
  );

  // Slip negativo = accelerazione opposta al moto (frenata): conta il modulo.
  const carving =
    Number.isFinite(slip) && Math.abs(slip) <= input.thresholds.slipMaxDeg;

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
    loadMaxG,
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
  // Solo le curve con slip misurabile contano: senza GPS non si inventa 0%.
  const measured = turns.filter((x) => Number.isFinite(x.slipApexDeg));
  const carving = measured.filter((x) => x.carving).length;
  return {
    durationS,
    rateHz,
    gapCount,
    gapDurationS,
    turnCount: turns.length,
    leftTurns: turns.filter((x) => x.side === 'left').length,
    rightTurns: turns.filter((x) => x.side === 'right').length,
    carvingPercent: measured.length > 0 ? (100 * carving) / measured.length : NaN,
    // Media dei moduli: una frenata (slip negativo) non deve compensare una carve.
    slipMeanDeg: nanMean(turns.map((x) => Math.abs(x.slipApexDeg))),
    edgeAngleMaxDeg: nanMax(turns.map((x) => x.edgeAngleMaxDeg)),
    radiusMeanM: nanMean(turns.map((x) => x.radiusM)),
    speedMeanMps,
    loadPeakG: nanMax(turns.map((x) => x.loadMaxG)),
    vibrationMeanG2: nanMean(turns.map((x) => x.vibrationG2)),
    turns,
  };
}
