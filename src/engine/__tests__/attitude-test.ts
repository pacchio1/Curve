import { madgwickStep, runMadgwick } from '../attitude';
import { IDENTITY_QUAT, qRotate, qYawDeg } from '../math';
import type { Quat } from '../types';

const close = (a: number, b: number, tol: number) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('filtro di Madgwick', () => {
  test('a riposo resta sull identita', () => {
    let q: Quat = IDENTITY_QUAT;
    for (let i = 0; i < 500; i++) {
      q = madgwickStep(q, [0, 0, 0], [0, 0, 1], 0.01, 0.3);
    }
    close(q[0], 1, 1e-3);
    close(q[1], 0, 1e-3);
    close(q[2], 0, 1e-3);
    close(q[3], 0, 1e-3);
  });

  test('converge alla gravita misurata (telefono inclinato)', () => {
    // Telefono inclinato di 45 gradi attorno a X: accel = [0, sin45, cos45].
    const accel: [number, number, number] = [0, Math.SQRT1_2, Math.SQRT1_2];
    let q: Quat = IDENTITY_QUAT;
    for (let i = 0; i < 3000; i++) {
      q = madgwickStep(q, [0, 0, 0], accel, 0.01, 0.3);
    }
    // L'accelerazione misurata, ruotata nel mondo, deve puntare su +Z.
    const r = qRotate(q, accel);
    close(r[0], 0, 0.02);
    close(r[1], 0, 0.02);
    close(r[2], 1, 0.02);
  });

  test('integra lo yaw dal giroscopio', () => {
    const samples = Array.from({ length: 100 }, (_, i) => ({
      t: i * 0.01,
      accel: [0, 0, 1] as [number, number, number],
      gyro: [0, 0, 1] as [number, number, number], // 1 rad/s per 1 s
    }));
    const qs = runMadgwick(samples, 0.01);
    close(qYawDeg(qs[qs.length - 1]), (180 * 1) / Math.PI, 2);
  });
});
