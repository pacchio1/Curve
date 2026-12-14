/**
 * Registratore IMU basato su expo-sensors.
 *
 * Unisce accelerometro e giroscopio in un unico flusso di campioni con
 * timestamp relativo (secondi dall'inizio) e calcola rate/buchi in tempo reale.
 * Il trasporto su disco e' responsabilita' del chiamante (`onSamples`).
 */

import { Accelerometer, Gyroscope } from 'expo-sensors';

import type { Vec3 } from '@/engine/types';

import { StreamStats, type StreamStatsSnapshot } from './stream-stats';

/** Campione registrato. Unita': accelerazione in g, giroscopio in rad/s. */
export interface RecordedSample {
  /** Secondi dall'inizio della registrazione. */
  t: number;
  /** Accelerazione in g (include la gravita'). */
  a: Vec3;
  /** Velocita' angolare in rad/s. */
  g: Vec3;
}

export interface RecorderOptions {
  /** Frequenza attesa (default 100 Hz), usata per soglie e flush. */
  targetHz?: number;
  /** Ogni quanti ms consegnare il buffer a `onSamples` (default 500). */
  flushIntervalMs?: number;
  /** Ogni quanti ms aggiornare le statistiche (default 250). */
  statsIntervalMs?: number;
  /** Buffer di campioni da scrivere su disco. */
  onSamples?: (samples: RecordedSample[]) => void;
  /** Statistiche live (rate, buchi, campioni). */
  onStats?: (stats: StreamStatsSnapshot) => void;
  /** Errore di lettura sensori. */
  onError?: (error: unknown) => void;
}

const MAX_GYRO_HISTORY = 8;
const CLOCK_TOLERANCE_S = 5;

interface TimedVec {
  t: number;
  v: Vec3;
}

function nowSeconds(): number {
  const perf = globalThis.performance;
  if (perf && typeof perf.now === 'function') {
    return perf.now() / 1000;
  }
  return Date.now() / 1000;
}

function isFiniteVec(x: number, y: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}

export class ImuRecorder {
  private readonly targetHz: number;
  private readonly flushIntervalMs: number;
  private readonly statsIntervalMs: number;
  private readonly options: RecorderOptions;

  private accelSub: { remove: () => void } | null = null;
  private gyroSub: { remove: () => void } | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  private stats: StreamStats;
  private pending: RecordedSample[] = [];
  private gyroHistory: TimedVec[] = [];
  private lastGyro: Vec3 = [0, 0, 0];

  private startTs: number | null = null;
  private lastT = 0;
  private lastSampleAtMs = 0;
  private hasSample = false;
  private lastStatsAt = 0;
  private gyroClockOffset: number | null = null;
  private running = false;
  private paused = false;
  private pausedAtMs = 0;
  private pausedAtT = 0;
  private pauses: { startS: number; endS: number }[] = [];

  constructor(options: RecorderOptions = {}) {
    this.options = options;
    this.targetHz = options.targetHz ?? 100;
    this.flushIntervalMs = options.flushIntervalMs ?? 500;
    this.statsIntervalMs = options.statsIntervalMs ?? 250;
    this.stats = new StreamStats({ targetHz: this.targetHz });
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Intervalli di pausa (secondi dall'inizio), per escluderli dall'analisi. */
  getPauses(): { startS: number; endS: number }[] {
    return this.pauses.map((pause) => ({ ...pause }));
  }

  /** Sospende la registrazione: i campioni arrivati nel frattempo si scartano. */
  pause(): void {
    if (!this.running || this.paused) {
      return;
    }
    this.flush(false);
    this.paused = true;
    this.pausedAtMs = Date.now();
    this.pausedAtT = this.lastT;
  }

  /** Riprende: la pausa non conta come buco ne' abbassa il rate. */
  resume(): void {
    if (!this.running || !this.paused) {
      return;
    }
    const dt = Math.max(0, (Date.now() - this.pausedAtMs) / 1000);
    this.paused = false;
    this.stats.skipPause(dt);
    this.pauses.push({ startS: this.pausedAtT, endS: this.pausedAtT + dt });
  }

  /** Verifica che accelerometro e giroscopio siano disponibili. */
  async isAvailable(): Promise<boolean> {
    const [accel, gyro] = await Promise.all([
      Accelerometer.isAvailableAsync(),
      Gyroscope.isAvailableAsync(),
    ]);
    return accel && gyro;
  }

  /** Avvia la lettura a ~`targetHz`. Ritorna false se i sensori non sono disponibili. */
  async start(): Promise<boolean> {
    if (this.running) {
      return true;
    }

    const available = await this.isAvailable();
    if (!available) {
      this.options.onError?.(new Error('Sensori non disponibili'));
      return false;
    }

    this.stats = new StreamStats({ targetHz: this.targetHz });
    this.pauses = [];
    this.paused = false;
    this.pending = [];
    this.gyroHistory = [];
    this.lastGyro = [0, 0, 0];
    this.startTs = null;
    this.lastT = 0;
    this.hasSample = false;
    this.lastStatsAt = 0;
    this.gyroClockOffset = null;
    this.lastSampleAtMs = 0;

    const intervalMs = Math.max(1, Math.round(1000 / this.targetHz));
    Accelerometer.setUpdateInterval(intervalMs);
    Gyroscope.setUpdateInterval(intervalMs);

    this.accelSub = Accelerometer.addListener((sample) => {
      try {
        this.onAccel(sample.x, sample.y, sample.z, sample.timestamp);
      } catch (error) {
        this.options.onError?.(error);
      }
    });
    this.gyroSub = Gyroscope.addListener((sample) => {
      if (isFiniteVec(sample.x, sample.y, sample.z)) {
        this.onGyro(sample.x, sample.y, sample.z, sample.timestamp);
      }
    });

    // Flush periodico di sicurezza (in background i timer possono rallentare,
    // ma i callback dei sensori continuano a rifornire il buffer).
    this.flushTimer = setInterval(() => {
      this.flush(false);
    }, this.flushIntervalMs);

    this.running = true;
    return true;
  }

  /** Ferma la lettura e consegna i campioni residui. */
  stop(): StreamStatsSnapshot {
    if (!this.running) {
      return this.stats.snapshot();
    }

    if (this.paused) {
      const dt = Math.max(0, (Date.now() - this.pausedAtMs) / 1000);
      this.pauses.push({ startS: this.pausedAtT, endS: this.pausedAtT + dt });
      this.paused = false;
    }
    this.running = false;
    this.accelSub?.remove();
    this.gyroSub?.remove();
    this.accelSub = null;
    this.gyroSub = null;

    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    this.flush(true);
    this.options.onStats?.(this.stats.snapshot());
    return this.stats.snapshot();
  }

  getStats(): StreamStatsSnapshot {
    if (!this.hasSample || this.paused) {
      return this.stats.snapshot();
    }
    // Estende l'elapsed fino ad ora: cosi' un blocco dei sensori si vede subito
    // come rate basso/buchi, senza aspettare il campione successivo.
    const silenceS = Math.max(0, (Date.now() - this.lastSampleAtMs) / 1000);
    return this.stats.snapshot(this.lastT + silenceS);
  }

  /** Forza la consegna del buffer (usato when the app goes to background). */
  flushNow(): void {
    this.flush(true);
  }

  private onGyro(x: number, y: number, z: number, timestampMs: number): void {
    const t = this.normalizeTimestamp(timestampMs);
    const vec: Vec3 = [x, y, z];
    this.lastGyro = vec;
    this.gyroHistory.push({ t, v: vec });
    if (this.gyroHistory.length > MAX_GYRO_HISTORY) {
      this.gyroHistory.shift();
    }
  }

  private onAccel(x: number, y: number, z: number, timestampMs: number): void {
    if (!isFiniteVec(x, y, z)) {
      return;
    }

    if (this.paused) {
      return;
    }

    const t = this.normalizeTimestamp(timestampMs);
    if (this.hasSample && t <= this.lastT) {
      // Campione fuori ordine: scartato per non rompere le serie temporali.
      return;
    }

    const gyro = this.pickGyro(t);
    this.lastT = t;
    this.hasSample = true;
    this.lastSampleAtMs = Date.now();
    this.stats.push(t);
    this.pending.push({ t, a: [x, y, z], g: gyro });

    if (this.pending.length >= Math.max(10, Math.round(this.targetHz / 2))) {
      this.flush(false);
    }

    if (t - this.lastStatsAt >= this.statsIntervalMs / 1000) {
      this.lastStatsAt = t;
      this.options.onStats?.(this.stats.snapshot());
    }
  }

  /**
   * Sceglie il campione di giroscopio piu' vicino. Se gli orologi dei due
   * sensori non sono confrontabili (offset grande) usa l'ultimo arrivato.
   */
  private pickGyro(tAccel: number): Vec3 {
    if (this.gyroHistory.length === 0) {
      return [0, 0, 0];
    }

    if (this.gyroClockOffset === null) {
      const first = this.gyroHistory[0];
      this.gyroClockOffset = Math.abs(first.t - tAccel) <= CLOCK_TOLERANCE_S ? 0 : NaN;
    }

    if (Number.isNaN(this.gyroClockOffset)) {
      return this.lastGyro;
    }

    let best = this.gyroHistory[this.gyroHistory.length - 1];
    let bestDelta = Math.abs(best.t - tAccel);
    for (let i = this.gyroHistory.length - 2; i >= 0; i -= 1) {
      const candidate = this.gyroHistory[i];
      const delta = Math.abs(candidate.t - tAccel);
      if (delta < bestDelta) {
        best = candidate;
        bestDelta = delta;
      }
    }
    // Oltre 50 ms la coppia non e' affidabile: meglio l'ultimo valore noto.
    return best.v;
  }

  /**
   * Normalizza il timestamp del sensore in secondi dall'inizio.
   * expo-sensors su iOS restituisce secondi; su web/Android millisecondi.
   */
  private normalizeTimestamp(raw: number): number {
    let value = Number.isFinite(raw) && raw > 0 ? raw : nowSeconds();
    if (value > 1e9) {
      // Alcune piattaforme/web restituiscono millisecondi epoch.
      value /= 1000;
    }

    if (this.startTs === null) {
      this.startTs = value;
      return 0;
    }

    let t = value - this.startTs;
    if (!Number.isFinite(t) || t < 0) {
      t = this.lastT + 0.001;
    }
    return t;
  }

  private flush(force: boolean): void {
    if (this.pending.length === 0) {
      return;
    }
    if (!force && this.pending.length < 10) {
      return;
    }
    const batch = this.pending;
    this.pending = [];
    this.options.onSamples?.(batch);
  }
}
