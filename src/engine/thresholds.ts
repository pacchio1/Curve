/**
 * Soglie di default.
 *
 * ATTENZIONE: questi valori sono plausibili ma NON validati su neve.
 * Vanno tarati con la procedura di calibrazione descritta in test.md 5.5.
 * L'app deve mostrare chiaramente `thresholdsCalibrated: false` finche'
 * non vengono sostituiti con valori misurati.
 */

import type { Thresholds } from './types';

export const DEFAULT_THRESHOLDS: Thresholds = {
  slipMaxDeg: 10,
  vibrationMaxG2: 0.05,
  minTurnDurationS: 0.8,
  yawEnterRadS: 0.35,
  yawExitRadS: 0.12,
  // 45 invece di 15: i test a piedi (14/12) mostravano ~24 "curve" in 49 s con 15°,
  // quasi tutte oscillazioni del passo; a 45° restano ~14. Una curva da sci ruota
  // comunque molto di piu'. Valore comunque NON validato sulla neve.
  minTurnAngleDeg: 30,
  mergeGapS: 0.5,
  minSpeedMps: 3,
};

export const THRESHOLDS_CALIBRATED = false;
