import {
  IDENTITY_QUAT,
  qFromAxisAngle,
  qFromTwoVectors,
  qRotate,
  qYawDeg,
  UNIT_X,
  UNIT_Z,
  vAngleDeg,
} from '../math';

const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('quaternioni', () => {
  test('identita non cambia i vettori', () => {
    expect(qRotate(IDENTITY_QUAT, [1, 2, 3])).toEqual([1, 2, 3]);
  });

  test('rotazione di 90 gradi attorno a Z porta X su Y', () => {
    const q = qFromAxisAngle(UNIT_Z, Math.PI / 2);
    const r = qRotate(q, [1, 0, 0]);
    near(r[0], 0);
    near(r[1], 1);
    near(r[2], 0);
  });

  test('yaw di 90 gradi', () => {
    near(qYawDeg(qFromAxisAngle(UNIT_Z, Math.PI / 2)), 90, 1e-6);
  });

  test('qFromTwoVectors ruota davvero from su to', () => {
    const q = qFromTwoVectors([0, 0, 1], [0, 1, 0]);
    const r = qRotate(q, [0, 0, 1]);
    near(r[0], 0);
    near(r[1], 1);
    near(r[2], 0);
  });

  test('qFromTwoVectors con vettori opposti', () => {
    const q = qFromTwoVectors([1, 0, 0], [-1, 0, 0]);
    const r = qRotate(q, [1, 0, 0]);
    near(r[0], -1);
    near(r[1], 0);
    near(r[2], 0);
  });

  test('angolo tra vettori', () => {
    near(vAngleDeg([0, 0, 1], [0, 1, 0]), 90);
    near(vAngleDeg(UNIT_X, UNIT_X), 0);
  });
});
