/**
 * Stima dell'atteggiamento (body -> world) con filtro di Madgwick
 * senza magnetometro: la gravita' dall'accelerometro corregge roll e pitch,
 * il giroscopio integra lo yaw (che resta non osservabile dall'accel).
 *
 * Riferimento: S. Madgwick, "An efficient orientation filter for inertial and
 * inertial/magnetic sensor arrays", 2010. Implementazione indipendente.
 */

import { initialAttitude } from './calibration';
import { IDENTITY_QUAT, qMultiply, qNormalize, vNormalize } from './math';
import type { Quat, Vec3 } from './types';

/** Integra il giroscopio per dt secondi: q' = q + 0.5 * q ⊗ [0, w] * dt. */
export function integrateGyro(q: Quat, gyro: Vec3, dt: number): Quat {
  const [w, x, y, z] = q;
  const [gx, gy, gz] = gyro;
  const half = 0.5 * dt;
  return qNormalize([
    w - half * (x * gx + y * gy + z * gz),
    x + half * (w * gx + y * gz - z * gy),
    y + half * (w * gy + z * gx - x * gz),
    z + half * (w * gz + x * gy - y * gx),
  ]);
}

/**
 * Un passo del filtro di Madgwick con correzione di gravita'.
 *
 * @param q      atteggiamento corrente (body -> world)
 * @param gyro   velocita' angolare in rad/s (frame body)
 * @param accel  accelerazione in g (frame body), include la gravita'
 * @param dt     passo temporale in secondi
 * @param beta   guadagno del gradiente (0.05 lento, 0.3 aggressivo)
 */
export function madgwickStep(
  q: Quat,
  gyro: Vec3,
  accel: Vec3,
  dt: number,
  beta = 0.1,
): Quat {
  if (dt <= 0) {
    return qNormalize(q);
  }
  const a = vNormalize(accel);
  const hasGravity = a[0] !== 0 || a[1] !== 0 || a[2] !== 0;

  let qDot = qMultiply(q, [0, gyro[0], gyro[1], gyro[2]]).map((v) => 0.5 * v) as [
    number,
    number,
    number,
    number,
  ];

  if (hasGravity) {
    const [q0, q1, q2, q3] = q;
    // f = direzione stimata della gravita' (world +Z proiettata nel body) - misurata
    const f1 = 2 * (q1 * q3 - q0 * q2) - a[0];
    const f2 = 2 * (q0 * q1 + q2 * q3) - a[1];
    const f3 = 2 * (0.5 - q1 * q1 - q2 * q2) - a[2];
    // Gradiente J^T f (J e' lo Jacobiano di f rispetto a q)
    const g0 = 2 * (-q2 * f1 + q1 * f2);
    const g1 = 2 * (q3 * f1 + q0 * f2 - 2 * q1 * f3);
    const g2 = 2 * (-q0 * f1 + q3 * f2 - 2 * q2 * f3);
    const g3 = 2 * (q1 * f1 + q2 * f2);
    const n = Math.sqrt(g0 * g0 + g1 * g1 + g2 * g2 + g3 * g3);
    if (n > 1e-9) {
      qDot = [
        qDot[0] - (beta * g0) / n,
        qDot[1] - (beta * g1) / n,
        qDot[2] - (beta * g2) / n,
        qDot[3] - (beta * g3) / n,
      ];
    }
  }

  return qNormalize([
    q[0] + qDot[0] * dt,
    q[1] + qDot[1] * dt,
    q[2] + qDot[2] * dt,
    q[3] + qDot[3] * dt,
  ]);
}

/** Esegue il filtro su tutta una serie di campioni. */
export function runMadgwick(
  samples: readonly { t: number; accel: Vec3; gyro: Vec3 }[],
  beta = 0.1,
): Quat[] {
  const out: Quat[] = [];
  // Parte gia' "in piedi" sulla prima accelerazione: meno transitorio iniziale.
  let q: Quat =
    samples.length > 0 ? initialAttitude(vNormalize(samples[0].accel)) : IDENTITY_QUAT;
  for (let i = 0; i < samples.length; i++) {
    const dt = i === 0 ? 0 : samples[i].t - samples[i - 1].t;
    q = madgwickStep(q, samples[i].gyro, samples[i].accel, dt, beta);
    out.push(q);
  }
  return out;
}
