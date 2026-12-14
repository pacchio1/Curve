import {
  edgeAngleDeg,
  loadAlongAxisG,
  slipAngleDeg,
  summarizeSession,
  summarizeTurn,
  turnRadiusM,
} from '../metrics';
import { DEFAULT_THRESHOLDS } from '../thresholds';
import type { Turn, Vec3 } from '../types';

const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('metriche elementari', () => {
  test('edge angle: asse ripiegato a [0, 90] anche a testa in giu', () => {
    near(edgeAngleDeg([0, 0, -1]), 0);
    near(edgeAngleDeg([0, Math.sin(Math.PI / 6), -Math.cos(Math.PI / 6)]), 30, 1e-6);
  });

  test('edge angle: normale verticale = 0, inclinata 30 = 30', () => {
    near(edgeAngleDeg([0, 0, 1]), 0);
    near(edgeAngleDeg([0, Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]), 30);
  });

  test('slip: accelerazione perpendicolare alla velocita = carve (0)', () => {
    near(slipAngleDeg(0, [0, 1, 0]), 0);
    near(slipAngleDeg(90, [-1, 0, 0]), 0);
  });

  test('slip: accelerazione lungo la velocita = derapata (90)', () => {
    near(slipAngleDeg(0, [1, 0, 0]), 90);
  });

  test('slip e NaN senza accelerazione orizzontale', () => {
    expect(slipAngleDeg(0, [0, 0, 1])).toBeNaN();
  });

  test('raggio = velocita / yaw rate', () => {
    near(turnRadiusM(10, 0.2), 50);
    expect(turnRadiusM(10, 0)).toBeNaN();
    expect(turnRadiusM(0, 0.2)).toBeNaN();
  });

  test('carico lungo un asse, gravita esclusa', () => {
    near(loadAlongAxisG([0, 0, 2], [0, 0, 1]), 2);
    near(loadAlongAxisG([1, 1, 0], [1, 0, 0]), 1);
  });
});

describe('riepilogo curva e sessione', () => {
  const FS = 100;
  const n = 300;

  // 3 s: curva tra 1 s e 2 s, yaw rate 0.5 rad/s, bordo inclinato di 20 gradi.
  const t = Array.from({ length: n }, (_, i) => i / FS);
  const yawRate = t.map((s) => (s >= 1 && s < 2 ? 0.5 : 0));
  const tilt = (20 * Math.PI) / 180;
  const skiNormal: Vec3 = [0, Math.sin(tilt), Math.cos(tilt)];
  const linearAccel: Vec3 = [0, 0.5, 0]; // laterale puro (verso sinistra)
  const linearAccelWorld = t.map(() => linearAccel);
  const skiNormalWorld = t.map(() => skiNormal);
  const legAxisWorld = t.map(() => [0, 0, 1] as Vec3);
  const accelMagnitudeG = t.map((s, i) =>
    s >= 1 && s < 2 ? 1 + 0.5 * Math.sin((2 * Math.PI * 30 * i) / FS) : 1,
  );

  const turn: Turn = {
    startIndex: 100,
    endIndex: 199,
    apexIndex: 150,
    side: 'left',
    durationS: 1,
    turnAngleDeg: (0.5 * 180) / Math.PI,
  };

  test('curve con vibrazione 30 Hz e carve', () => {
    const m = summarizeTurn({
      turn,
      t,
      yawRate,
      linearAccelWorld,
      skiNormalWorld,
      legAxisWorld,
      accelMagnitudeG,
      speedMps: t.map(() => 10),
      headingDeg: t.map(() => 0),
      fs: FS,
      thresholds: DEFAULT_THRESHOLDS,
    });
    expect(m.side).toBe('left');
    near(m.edgeAngleMaxDeg, 20, 1e-6);
    near(m.slipApexDeg, 0, 1e-6);
    near(m.radiusM, 20, 1e-6);
    // Asse gamba verticale: la gravita' pesa 1 g anche con accelerazione solo laterale.
    near(m.loadApexG, 1, 1e-6);
    near(m.loadMaxG, 1, 1e-6);
    expect(m.vibrationG2).toBeGreaterThan(0.01);
    expect(m.carving).toBe(true);
  });

  test('senza direzione di moto slip e carving sono ignoti (NaN), non zero', () => {
    const m = summarizeTurn({
      turn,
      t,
      yawRate,
      linearAccelWorld,
      skiNormalWorld,
      legAxisWorld,
      accelMagnitudeG,
      fs: FS,
      thresholds: DEFAULT_THRESHOLDS,
    });
    expect(m.radiusM).toBeNaN();
    expect(m.slipApexDeg).toBeNaN();
    expect(m.carving).toBe(false);
  });

  test('riepilogo sessione', () => {
    const m = summarizeTurn({
      turn,
      t,
      yawRate,
      linearAccelWorld,
      skiNormalWorld,
      legAxisWorld,
      accelMagnitudeG,
      headingDeg: t.map(() => 0),
      fs: FS,
      thresholds: DEFAULT_THRESHOLDS,
    });
    const s = summarizeSession(3, FS, 0, 0, [m]);
    expect(s.turnCount).toBe(1);
    expect(s.leftTurns).toBe(1);
    expect(s.rightTurns).toBe(0);
    expect(s.carvingPercent).toBe(100);
    near(s.edgeAngleMaxDeg, 20, 1e-6);
    near(s.loadPeakG, 1, 1e-6);
  });

  test('riepilogo senza slip misurabile: carvingPercent e NaN', () => {
    const m = summarizeTurn({
      turn,
      t,
      yawRate,
      linearAccelWorld,
      skiNormalWorld,
      legAxisWorld,
      accelMagnitudeG,
      fs: FS,
      thresholds: DEFAULT_THRESHOLDS,
    });
    expect(summarizeSession(3, FS, 0, 0, [m]).carvingPercent).toBeNaN();
  });
});
