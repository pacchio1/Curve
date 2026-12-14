/**
 * Algebra vettoriale e quaternionica in TypeScript puro.
 * Convenzione: quaternioni Hamilton (w, x, y, z), rotazione body -> world.
 */

import type { Quat, Vec3 } from './types';

export const ZERO_VEC3: Vec3 = [0, 0, 0];
export const UNIT_X: Vec3 = [1, 0, 0];
export const UNIT_Y: Vec3 = [0, 1, 0];
export const UNIT_Z: Vec3 = [0, 0, 1];
export const IDENTITY_QUAT: Quat = [1, 0, 0, 0];

export function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vNorm(a: Vec3): number {
  return Math.sqrt(vDot(a, a));
}

export function vNormalize(a: Vec3): Vec3 {
  const n = vNorm(a);
  return n > 1e-9 ? vScale(a, 1 / n) : ZERO_VEC3;
}

/** Angolo tra due vettori, in gradi, in [0, 180]. */
export function vAngleDeg(a: Vec3, b: Vec3): number {
  const d = vDot(vNormalize(a), vNormalize(b));
  return (Math.acos(Math.min(1, Math.max(-1, d))) * 180) / Math.PI;
}

/** Componente orizzontale (piano XY del mondo), assumendo Z = up. */
export function vHorizontal(a: Vec3): Vec3 {
  return [a[0], a[1], 0];
}

/** Direzione di un vettore orizzontale in gradi, 0 = +X, senso antiorario. */
export function vHeadingDeg(a: Vec3): number {
  return (Math.atan2(a[1], a[0]) * 180) / Math.PI;
}

// --- Quaternioni -----------------------------------------------------------

export function qMultiply(a: Quat, b: Quat): Quat {
  const [aw, ax, ay, az] = a;
  const [bw, bx, by, bz] = b;
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export function qNormalize(q: Quat): Quat {
  const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  if (n < 1e-12) {
    return IDENTITY_QUAT;
  }
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

export function qConjugate(q: Quat): Quat {
  return [q[0], -q[1], -q[2], -q[3]];
}

export function qFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const n = vNormalize(axis);
  const half = angleRad / 2;
  const s = Math.sin(half);
  return [Math.cos(half), n[0] * s, n[1] * s, n[2] * s];
}

/** Ruota un vettore attorno a Z mondo di `angleRad` (per allineare frame). */
export function vRotateZ(v: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** Ruota il vettore v (frame body) nel frame world. */
export function qRotate(q: Quat, v: Vec3): Vec3 {
  // v' = q * v * q^-1, ottimizzato in forma v' = v + 2w(qv x v) + 2qv x (qv x v)
  const u: Vec3 = [q[1], q[2], q[3]];
  const w = q[0];
  const uv = vCross(u, v);
  const uuv = vCross(u, uv);
  return vAdd(v, vAdd(vScale(uv, 2 * w), vScale(uuv, 2)));
}

/** Angolo di imbardata (rotazione attorno a Z world), in gradi. */
export function qYawDeg(q: Quat): number {
  const x: Vec3 = qRotate(q, UNIT_X);
  return (Math.atan2(x[1], x[0]) * 180) / Math.PI;
}

/** Quaternione che porta il vettore `from` sul vettore `to` (rotazione minima). */
export function qFromTwoVectors(from: Vec3, to: Vec3): Quat {
  const a = vNormalize(from);
  const b = vNormalize(to);
  const d = vDot(a, b);
  if (d > 1 - 1e-9) {
    return IDENTITY_QUAT;
  }
  if (d < -1 + 1e-9) {
    // Vettori opposti: qualunque asse perpendicolare va bene.
    const axis = vNorm(vCross(a, UNIT_X)) < 1e-6 ? UNIT_Y : UNIT_X;
    return qFromAxisAngle(vCross(a, axis), Math.PI);
  }
  const c = vCross(a, b);
  const q: Quat = [1 + d, c[0], c[1], c[2]];
  return qNormalize(q);
}
