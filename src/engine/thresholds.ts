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
  minTurnAngleDeg: 15,
  mergeGapS: 0.5,
  minSpeedMps: 3,
};

export const THRESHOLDS_CALIBRATED = false;
