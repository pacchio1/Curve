/**
 * Calibrazione: dal frame del telefono (sconosciuto, in tasca sul femore)
 * al frame "mondo" con Z verticale e X lungo la direzione di moto.
 *
 * Assunzioni (documentate, da validare su neve):
 * - a telefono fermo l'accelerometro misura solo la gravita' (1 g verso l'alto);
 * - la direzione di moto si ricava dal GPS quando disponibile;
 * - senza GPS la direzione resta quella del telefono: lo yaw e' arbitrario,
 *   ma le metriche relative (slip, curvatura) restano valide.
 */

import { qFromAxisAngle, qFromTwoVectors, qMultiply, UNIT_Z, vNormalize } from './math';
import type { Quat, Vec3 } from './types';

/** Direzione "su" nel frame del telefono, mediata su campioni (idealmente a riposo). */
export function estimateUpBody(accels: readonly Vec3[]): Vec3 {
  if (accels.length === 0) {
    return [0, 0, 1];
  }
  let x = 0;
  let y = 0;
  let z = 0;
  for (const a of accels) {
    x += a[0];
    y += a[1];
    z += a[2];
  }
  return vNormalize([x, y, z]);
}

/**
 * Atteggiamento iniziale che porta la direzione "su" misurata su +Z mondo.
 * Yaw arbitrario: viene corretto dall'heading GPS se disponibile.
 */
export function initialAttitude(upBody: Vec3): Quat {
  return qFromTwoVectors(upBody, UNIT_Z);
}

/**
 * Ruota il frame mondo attorno a Z per allineare X alla direzione di moto.
 * @param q          atteggiamento body -> mondo
 * @param headingDeg direzione di moto nel mondo attuale (gradi, atan2(y, x))
 */
export function alignHeading(q: Quat, headingDeg: number): Quat {
  const h = (headingDeg * Math.PI) / 180;
  return qMultiply(qFromAxisAngle(UNIT_Z, -h), q);
}
