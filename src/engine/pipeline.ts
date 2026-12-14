/**
 * Pipeline completa: campioni grezzi -> metriche di sessione.
 *
 * Puro TypeScript (nessun import Expo/RN): gira in Node nei test e dentro l'app.
 * Passi: pulizia/ordine -> filtri -> Madgwick -> frame mondo -> segmentazione ->
 * metriche per curva -> riepilogo.
 *
 * ATTENZIONE: senza calibrazione di montaggio (Fase 5) il frame "mondo" ha
 * heading arbitrario e gli assi del telefono non coincidono con quelli dello sci.
 * Le metriche sono quindi stime, da marcare come non calibrate nell'UI.
 */

import { runMadgwick } from './attitude';
import { effectiveRate, findGaps, lowPass } from './filters';
import { qRotate, vNorm, vScale } from './math';
import { summarizeSession, summarizeTurn } from './metrics';
import { segmentOptionsFromThresholds, segmentTurns } from './segmentation';
import { DEFAULT_THRESHOLDS } from './thresholds';
import type { ImuSample, SessionMetrics, Thresholds, Vec3 } from './types';

const GRAVITY = 9.80665;

/** Campione in ingresso: accelerazione in g, giroscopio in rad/s. */
export interface AnalyzeSample {
  t: number;
  accel: Vec3;
  gyro: Vec3;
}

/** Fix GPS: `tMs` e' epoch in millisecondi (come lo salva il task). */
export interface GpsPoint {
  tMs: number;
  speed?: number | null;
  heading?: number | null;
  altitude?: number | null;
}

export interface AnalyzeOptions {
  /** Frequenza nominale, per la soglia dei buchi. Default 100. */
  fs?: number;
  thresholds?: Thresholds;
  /** Inizio sessione (epoch ms) per allineare i fix GPS. */
  startedAtMs?: number;
  gps?: readonly GpsPoint[];
  /** Oltre questa percentuale di buchi la qualita' e' "low". Default 10. */
  maxGapPct?: number;
  /** Sotto questo rate la qualita' e' "low". Default 80. */
  minRateHz?: number;
}

export interface SessionAnalysis {
  metrics: SessionMetrics;
  quality: 'high' | 'low';
  gapPct: number;
  /** Campioni effettivamente usati dopo pulizia e deduplica. */
  usedSamples: number;
  /** Finestre temporali delle curve (secondi dall'inizio sessione). */
  turnWindows: TurnWindow[];
}

export interface TurnWindow {
  side: 'left' | 'right';
  startS: number;
  endS: number;
  apexS: number;
}

function finiteVec(v: Vec3): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

function emptyAnalysis(): SessionAnalysis {
  const metrics = summarizeSession(0, 0, 0, 0, []);
  return { metrics, quality: 'low', gapPct: 100, usedSamples: 0, turnWindows: [] };
}

/** Interpola una serie GPS (tempi in secondi) sul tempo `t`; NaN fuori range. */
function interpolateAtTimes(
  points: readonly { t: number; value: number }[],
  times: readonly number[]
): number[] {
  return times.map((time) => {
    if (points.length === 0) {
      return NaN;
    }
    if (time <= points[0].t) {
      return time >= points[0].t - 5 ? points[0].value : NaN;
    }
    const last = points[points.length - 1];
    if (time >= last.t) {
      return time <= last.t + 5 ? last.value : NaN;
    }
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      if (time <= b.t) {
        if (b.t - a.t > 30) {
          // Buco GPS troppo lungo: meglio non inventare.
          return NaN;
        }
        const ratio = b.t === a.t ? 0 : (time - a.t) / (b.t - a.t);
        if (!Number.isFinite(a.value) || !Number.isFinite(b.value)) {
          return NaN;
        }
        return a.value + (b.value - a.value) * ratio;
      }
    }
    return NaN;
  });
}

/**
 * Analizza una sessione. Non lancia: con dati insufficienti restituisce
 * metriche vuote e `quality: "low"`.
 */
export function analyzeSession(
  samples: readonly AnalyzeSample[],
  options: AnalyzeOptions = {}
): SessionAnalysis {
  const fs = options.fs ?? 100;
  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
  const maxGapPct = options.maxGapPct ?? 10;
  const minRateHz = options.minRateHz ?? 80;

  if (samples.length < 3) {
    return emptyAnalysis();
  }

  // Ordina e scarta duplicati/timestamp non validi: le metriche assumono t crescente.
  const clean: AnalyzeSample[] = [];
  for (const sample of samples) {
    if (
      !Number.isFinite(sample.t) ||
      !finiteVec(sample.accel) ||
      !finiteVec(sample.gyro)
    ) {
      continue;
    }
    const previous = clean[clean.length - 1];
    if (previous && sample.t <= previous.t) {
      continue;
    }
    clean.push(sample);
  }

  if (clean.length < 3) {
    return emptyAnalysis();
  }

  const t = clean.map((s) => s.t);
  const durationS = t[t.length - 1] - t[0];
  if (!(durationS > 0)) {
    return emptyAnalysis();
  }

  const gaps = findGaps(t, fs);
  const gapDurationS = gaps.reduce((sum, gap) => sum + gap.durationS, 0);
  const gapPct = Math.min(100, (100 * gapDurationS) / durationS);
  const rateHz = effectiveRate(clean.length, durationS);

  // Filtro passa-basso 18 Hz: toglie il rumore che confonde l'atteggiamento.
  const cutoff = 18;
  const accelX = lowPass(clean.map((s) => s.accel[0]), cutoff, rateHz);
  const accelY = lowPass(clean.map((s) => s.accel[1]), cutoff, rateHz);
  const accelZ = lowPass(clean.map((s) => s.accel[2]), cutoff, rateHz);
  const gyroX = lowPass(clean.map((s) => s.gyro[0]), cutoff, rateHz);
  const gyroY = lowPass(clean.map((s) => s.gyro[1]), cutoff, rateHz);
  const gyroZ = lowPass(clean.map((s) => s.gyro[2]), cutoff, rateHz);

  const filtered: ImuSample[] = clean.map((s, i) => ({
    t: s.t,
    accel: [accelX[i], accelY[i], accelZ[i]],
    gyro: [gyroX[i], gyroY[i], gyroZ[i]],
  }));

  const quats = runMadgwick(filtered);

  const yawRate: number[] = [];
  const linearAccelWorld: Vec3[] = [];
  const skiNormalWorld: Vec3[] = [];
  const legAxisWorld: Vec3[] = [];
  const accelMagnitudeG: number[] = [];

  for (let i = 0; i < filtered.length; i += 1) {
    const q = quats[i];
    const sample = filtered[i];
    const accelMs2 = vScale(sample.accel, GRAVITY);
    const accelWorld = qRotate(q, accelMs2);
    linearAccelWorld.push([
      accelWorld[0],
      accelWorld[1],
      accelWorld[2] - GRAVITY,
    ]);
    yawRate.push(qRotate(q, sample.gyro)[2]);
    skiNormalWorld.push(qRotate(q, [0, 0, 1]));
    legAxisWorld.push(qRotate(q, [0, 1, 0]));
    accelMagnitudeG.push(vNorm(sample.accel));
  }

  let speedMps: number[] | undefined;
  let headingDeg: number[] | undefined;
  if (options.gps && options.gps.length > 0 && options.startedAtMs) {
    const start = options.startedAtMs;
    const valid = options.gps
      .filter((p) => Number.isFinite(p.tMs))
      .map((p) => ({
        t: (p.tMs - start) / 1000,
        speed: p.speed ?? NaN,
        heading: p.heading ?? NaN,
      }));

    const speedPoints = valid
      .filter((p) => Number.isFinite(p.speed) && p.speed >= 0)
      .map((p) => ({ t: p.t, value: p.speed }));
    const headingPoints = valid
      .filter((p) => Number.isFinite(p.heading) && p.heading >= 0)
      .map((p) => ({ t: p.t, value: p.heading }));

    if (speedPoints.length > 0) {
      speedMps = interpolateAtTimes(speedPoints, t);
    }
    if (headingPoints.length > 0) {
      headingDeg = interpolateAtTimes(headingPoints, t);
    }
  }

  const turns = segmentTurns(t, yawRate, segmentOptionsFromThresholds(thresholds));
  const turnMetrics = turns.map((turn) =>
    summarizeTurn({
      turn,
      t,
      yawRate,
      linearAccelWorld,
      skiNormalWorld,
      legAxisWorld,
      accelMagnitudeG,
      speedMps,
      headingDeg,
      fs: rateHz,
      thresholds,
    })
  );

  const validSpeeds = (speedMps ?? []).filter(
    (value) => Number.isFinite(value) && value >= 0
  );
  const speedMeanMps =
    validSpeeds.length > 0
      ? validSpeeds.reduce((sum, value) => sum + value, 0) / validSpeeds.length
      : NaN;

  const metrics = summarizeSession(
    durationS,
    rateHz,
    gaps.length,
    gapDurationS,
    turnMetrics,
    speedMeanMps
  );
  const quality = gapPct <= maxGapPct && rateHz >= minRateHz ? 'high' : 'low';
  const turnWindows: TurnWindow[] = turns.map((turn) => ({
    side: turn.side,
    startS: t[turn.startIndex],
    endS: t[turn.endIndex],
    apexS: t[turn.apexIndex],
  }));

  return { metrics, quality, gapPct, usedSamples: clean.length, turnWindows };
}
