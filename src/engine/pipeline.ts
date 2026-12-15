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
import { qRotate, qYawDeg, vNorm, vRotateZ, vScale } from './math';
import { summarizeSession, summarizeTurn } from './metrics';
import { segmentOptionsFromThresholds, segmentTurns } from './segmentation';
import { DEFAULT_THRESHOLDS } from './thresholds';
import type { ImuSample, SessionMetrics, Thresholds, Vec3 } from './types';

const GRAVITY = 9.80665;

/** Sotto questa velocita' sei fermo (o quasi): esclusa dalla media in movimento. */
export const MIN_MOVING_SPEED_MPS = 1;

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
  lat?: number | null;
  lon?: number | null;
  /** Accuratezza orizzontale in metri, se nota. */
  accuracy?: number | null;
}

export interface PauseInterval {
  /** Secondi dall'inizio della registrazione. */
  startS: number;
  endS: number;
}

export interface AnalyzeOptions {
  /** Frequenza nominale, per la soglia dei buchi. Default 100. */
  fs?: number;
  thresholds?: Thresholds;
  /** Inizio sessione (epoch ms) per allineare i fix GPS. */
  startedAtMs?: number;
  gps?: readonly GpsPoint[];
  /** Pause della registrazione: quegli intervalli non contano come buchi. */
  pauses?: readonly PauseInterval[];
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

/** Media mobile centrata (fase nulla): adatta allo smoothing offline. */
function movingAverageCentered(values: readonly number[], window: number): number[] {
  if (window <= 1) {
    return [...values];
  }
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j += 1) {
      sum += values[j];
      count += 1;
    }
    return sum / count;
  });
}

function emptyAnalysis(): SessionAnalysis {
  const metrics = summarizeSession(0, 0, 0, 0, []);
  return { metrics, quality: 'low', gapPct: 100, usedSamples: 0, turnWindows: [] };
}

/**
 * Interpola l'heading (gradi) srotolando i giri: tra 350 e 10 gradi deve passare
 * per 360/0, non per 180.
 */
export function interpolateHeadingAtTimes(
  points: readonly { t: number; value: number }[],
  times: readonly number[]
): number[] {
  if (points.length === 0) {
    return times.map(() => NaN);
  }
  const unwrapped: { t: number; value: number }[] = [];
  for (const point of points) {
    const previous = unwrapped[unwrapped.length - 1];
    const value =
      previous === undefined
        ? point.value
        : point.value + 360 * Math.round((previous.value - point.value) / 360);
    unwrapped.push({ t: point.t, value });
  }
  return interpolateAtTimes(unwrapped, times).map((value) =>
    Number.isFinite(value) ? ((value % 360) + 360) % 360 : NaN
  );
}

/**
 * Offset di yaw tra frame mondo di Madgwick e direzione di moto GPS.
 * Il frame mondo ha yaw arbitrario: la media circolare di (heading GPS - yaw
 * telefono) assorbe il montaggio e allinea i due riferimenti.
 */
export function estimateWorldHeadingOffset(
  quats: readonly { 0: number; 1: number; 2: number; 3: number }[],
  headingDeg: readonly number[]
): number {
  let sumCos = 0;
  let sumSin = 0;
  const n = Math.min(quats.length, headingDeg.length);
  for (let i = 0; i < n; i += 1) {
    if (!Number.isFinite(headingDeg[i])) {
      continue;
    }
    const yaw = qYawDeg(quats[i] as [number, number, number, number]);
    if (!Number.isFinite(yaw)) {
      continue;
    }
    const delta = ((headingDeg[i] - yaw) * Math.PI) / 180;
    sumCos += Math.cos(delta);
    sumSin += Math.sin(delta);
  }
  if (sumCos === 0 && sumSin === 0) {
    return NaN;
  }
  return Math.atan2(sumSin, sumCos);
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

  // Ordina per timestamp (un file importato disordinato non deve perdere
  // campioni) e scarta duplicati/timestamp non validi: le metriche assumono
  // t crescente.
  const ordered = [...samples].sort((a, b) => a.t - b.t);
  const clean: AnalyzeSample[] = [];
  for (const sample of ordered) {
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

  const pauses = (options.pauses ?? []).filter(
    (pause) => Number.isFinite(pause.startS) && Number.isFinite(pause.endS) && pause.endS > pause.startS
  );
  const pauseTotalS = pauses.reduce((sum, pause) => sum + (pause.endS - pause.startS), 0);
  // Il rate e i buchi si misurano sul tempo attivo: la pausa non e' un buco.
  const activeDurationS = Math.max(1 / fs, durationS - Math.min(durationS, pauseTotalS));
  const gaps = findGaps(t, fs).filter((gap) => {
    const startS = t[gap.afterIndex];
    const endS = startS + gap.durationS;
    return !pauses.some((pause) => startS >= pause.startS - 0.05 && endS <= pause.endS + 0.05);
  });
  const gapDurationS = gaps.reduce((sum, gap) => sum + gap.durationS, 0);
  const gapPct = Math.min(100, (100 * gapDurationS) / activeDurationS);
  const rateHz = effectiveRate(clean.length, activeDurationS);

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
    // In g: il carico e le soglie sono espressi in g, non in m/s2.
    linearAccelWorld.push([
      accelWorld[0] / GRAVITY,
      accelWorld[1] / GRAVITY,
      accelWorld[2] / GRAVITY - 1,
    ]);
    // Giroscopio grezzo: il passabasso a 18 Hz mangiava i picchi di yaw delle curve corte.
    yawRate.push(qRotate(q, clean[i].gyro)[2]);
    skiNormalWorld.push(qRotate(q, [0, 0, 1]));
    legAxisWorld.push(qRotate(q, [0, 1, 0]));
    // Vibrazione 20-45 Hz dal segnale grezzo: quello filtrato (passa-basso
    // 18 Hz) avrebbe gia' cancellato la banda che vogliamo misurare.
    accelMagnitudeG.push(vNorm(clean[i].accel));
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

    let speedPoints = valid
      .filter((p) => Number.isFinite(p.speed) && p.speed >= 0)
      .map((p) => ({ t: p.t, value: p.speed }));
    let headingPoints = valid
      .filter((p) => Number.isFinite(p.heading) && p.heading >= 0)
      .map((p) => ({ t: p.t, value: p.heading }));

    // Posizioni usabili: coordinate valide e accuratezza non pessima.
    const positioned = options.gps
      .filter(
        (p) =>
          Number.isFinite(p.tMs) &&
          Number.isFinite(p.lat ?? NaN) &&
          Number.isFinite(p.lon ?? NaN) &&
          !((p.accuracy ?? 0) > 100)
      )
      .sort((a, b) => a.tMs - b.tMs);

    const displacement = (a: GpsPoint, b: GpsPoint) => {
      const dNorth = ((b.lat as number) - (a.lat as number)) * 111_320;
      const dEast =
        ((b.lon as number) - (a.lon as number)) *
        111_320 *
        Math.cos((((a.lat as number) + (b.lat as number)) / 2) * (Math.PI / 180));
      return { dNorth, dEast, distance: Math.hypot(dNorth, dEast) };
    };

    // Uno spostamento e' affidabile solo se supera il rumore dei due fix:
    // da fermo il GPS vaga facilmente di 10-15 m con accuratezza 20-30 m, e
    // senza questo cancello nascerebbero heading/velocita' inventate (slip
    // e carving su un telefono fermo). Accuratezza assente = 0 (nessun gate).
    const minReliableDistanceM = (a: GpsPoint, b: GpsPoint): number =>
      Math.max(3, 0.5 * ((a.accuracy ?? 0) + (b.accuracy ?? 0)));

    // Molti fix non hanno il campo heading: ricava la direzione dallo spostamento.
    if (headingPoints.length === 0) {
      for (let i = 1; i < positioned.length; i += 1) {
        const a = positioned[i - 1];
        const b = positioned[i];
        const { dNorth, dEast, distance } = displacement(a, b);
        if (distance < minReliableDistanceM(a, b)) {
          continue; // fermo o GPS rumoroso: direzione inaffidabile
        }
        const deg = (Math.atan2(dEast, dNorth) * 180) / Math.PI;
        headingPoints.push({ t: ((a.tMs + b.tMs) / 2 - start) / 1000, value: (deg + 360) % 360 });
      }
    }

    // iOS a volte da' speed = -1 anche in movimento: ricava la velocita' dai fix.
    if (speedPoints.length === 0) {
      for (let i = 1; i < positioned.length; i += 1) {
        const a = positioned[i - 1];
        const b = positioned[i];
        const dt = (b.tMs - a.tMs) / 1000;
        if (dt < 0.5 || dt > 30) {
          continue;
        }
        const { distance } = displacement(a, b);
        if (distance < minReliableDistanceM(a, b)) {
          continue; // fermo o vagabondaggio GPS entro l'accuratezza dichiarata
        }
        const speed = distance / dt;
        if (speed > 45) {
          continue; // oltre 160 km/h: salto GPS, non velocita' reale
        }
        speedPoints.push({ t: ((a.tMs + b.tMs) / 2 - start) / 1000, value: speed });
      }
    }

    if (speedPoints.length > 0) {
      speedMps = interpolateAtTimes(speedPoints, t);
    }
    if (headingPoints.length > 0) {
      headingDeg = interpolateHeadingAtTimes(headingPoints, t);
    }
  }

  // Media mobile ~0.15 s: lo yaw grezzo alterna segno a ogni passo e spezzava le curve.
  const smoothedYawRate = movingAverageCentered(yawRate, Math.max(1, Math.round(rateHz * 0.15)));
  // Allinea il frame mondo alla direzione di moto GPS: senza, lo slip confronta
  // un bearing geografico con accelerazioni in un frame a yaw arbitrario.
  let linearAccelForMetrics = linearAccelWorld;
  let legAxisForMetrics = legAxisWorld;
  if (headingDeg) {
    const offset = estimateWorldHeadingOffset(quats, headingDeg);
    if (Number.isFinite(offset) && Math.abs(offset) > 1e-6) {
      linearAccelForMetrics = linearAccelWorld.map((v) => vRotateZ(v, offset));
      legAxisForMetrics = legAxisWorld.map((v) => vRotateZ(v, offset));
    }
  }

  const turns = segmentTurns(t, smoothedYawRate, segmentOptionsFromThresholds(thresholds));
  const turnMetrics = turns.map((turn) =>
    summarizeTurn({
      turn,
      t,
      yawRate: smoothedYawRate,
      linearAccelWorld: linearAccelForMetrics,
      skiNormalWorld,
      legAxisWorld: legAxisForMetrics,
      accelMagnitudeG,
      speedMps,
      headingDeg,
      fs: rateHz,
      thresholds,
    })
  );

  // "Velocita' media" = media solo in movimento (>= 1 m/s): fermi in partenza,
  // code alla seggiovia e risalita trascinerebbero il valore verso lo zero.
  const validSpeeds = (speedMps ?? []).filter(
    (value) => Number.isFinite(value) && value >= MIN_MOVING_SPEED_MPS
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
