/**
 * Tracker live per la schermata di debug: riproduce in tempo reale la stessa
 * macchina a stati della segmentazione offline (enter/exit, angolo minimo,
 * durata minima), cosi' chi guarda lo schermo vede cio' che il motore
 * registrerebbe come curva — freccia a sinistra/destra inclusa.
 *
 * Lo yaw rate arriva gia' ruotato nel frame mondo (componente Z) e viene
 * smussato qui con una media esponenziale (~0.15 s), come la media mobile
 * centrata della pipeline offline.
 */

import { DEFAULT_THRESHOLDS } from './thresholds';
import type { Thresholds, TurnSide } from './types';

export interface LiveTurnSnapshot {
  /** Yaw rate smussato, gradi/s (positivo = curva a sinistra). */
  yawRateDegS: number;
  /** Stato corrente: in curva a sinistra, a destra, oppure fuori curva. */
  state: 'left' | 'right' | 'straight';
  /** Angolo accumulato nella curva corrente, gradi. */
  currentAngleDeg: number;
  /** Durata della curva corrente, secondi. */
  currentDurationS: number;
  /** Curve concluse e valide (durata/angolo sopra le soglie del motore). */
  leftTurns: number;
  rightTurns: number;
}

const SMOOTHING_TAU_S = 0.15;
// Come in segmentation.ts: oltre questo buco la curva si chiude.
const GAP_SPLIT_S = 0.5;

/** Tracker stateful: alimenta con campioni (yawRateRadS, dtS). */
export class LiveTurnTracker {
  private readonly thresholds: Thresholds;
  private smoothedYaw = 0;
  private side: TurnSide | null = null;
  private angleRad = 0;
  private durationS = 0;
  private leftTurns = 0;
  private rightTurns = 0;

  constructor(thresholds: Thresholds = DEFAULT_THRESHOLDS) {
    this.thresholds = thresholds;
  }

  reset(): void {
    this.smoothedYaw = 0;
    this.side = null;
    this.angleRad = 0;
    this.durationS = 0;
    this.leftTurns = 0;
    this.rightTurns = 0;
  }

  private completeCurrent(): void {
    if (this.side === null) {
      return;
    }
    const angleDeg = (this.angleRad * 180) / Math.PI;
    if (
      this.durationS >= this.thresholds.minTurnDurationS &&
      angleDeg >= this.thresholds.minTurnAngleDeg
    ) {
      if (this.side === 'left') {
        this.leftTurns += 1;
      } else {
        this.rightTurns += 1;
      }
    }
    this.side = null;
    this.angleRad = 0;
    this.durationS = 0;
  }

  /** Avanza di un campione. `dtS` e' il passo dal campione precedente. */
  push(yawRateRadS: number, dtS: number): LiveTurnSnapshot {
    const dt = Number.isFinite(dtS) && dtS > 0 ? Math.min(dtS, 1) : 0;
    const alpha = dt > 0 ? dt / (SMOOTHING_TAU_S + dt) : 0;
    this.smoothedYaw += alpha * (yawRateRadS - this.smoothedYaw);

    if (dt > GAP_SPLIT_S) {
      this.completeCurrent();
      this.smoothedYaw = yawRateRadS;
    }

    const y = this.smoothedYaw;
    if (this.side === null) {
      if (Math.abs(y) > this.thresholds.yawEnterRadS) {
        this.side = y > 0 ? 'left' : 'right';
        this.angleRad = 0;
        this.durationS = 0;
      }
    } else {
      const sign = this.side === 'left' ? 1 : -1;
      const opposite = Math.sign(y) !== 0 && Math.sign(y) !== sign;
      if (opposite && Math.abs(y) > this.thresholds.yawEnterRadS) {
        this.completeCurrent();
        this.side = y > 0 ? 'left' : 'right';
        this.angleRad = 0;
        this.durationS = 0;
      } else if (Math.abs(y) < this.thresholds.yawExitRadS) {
        this.completeCurrent();
      } else {
        this.durationS += dt;
        if (!opposite) {
          this.angleRad += Math.abs(y) * dt;
        }
      }
    }

    return this.snapshot();
  }

  snapshot(): LiveTurnSnapshot {
    return {
      yawRateDegS: (this.smoothedYaw * 180) / Math.PI,
      state: this.side ?? 'straight',
      currentAngleDeg: (this.angleRad * 180) / Math.PI,
      currentDurationS: this.durationS,
      leftTurns: this.leftTurns,
      rightTurns: this.rightTurns,
    };
  }
}
