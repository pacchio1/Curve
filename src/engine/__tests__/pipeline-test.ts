import { analyzeSession, type AnalyzeSample, type GpsPoint } from '../pipeline';
import type { Vec3 } from '../types';

const FS = 100;

interface SyntheticOptions {
  seconds: number;
  yawRateRadS?: number;
  turnFromS?: number;
  turnToS?: number;
  accel?: Vec3;
  startedAtMs?: number;
}

function synthetic({
  seconds,
  yawRateRadS = 0,
  turnFromS = 0,
  turnToS = 0,
  accel = [0, 0, 1],
  startedAtMs = 0,
}: SyntheticOptions): AnalyzeSample[] {
  const n = Math.round(seconds * FS);
  return Array.from({ length: n }, (_, i) => {
    const t = i / FS;
    const inTurn = t >= turnFromS && t < turnToS;
    return {
      t,
      accel,
      gyro: [0, 0, inTurn ? yawRateRadS : 0] as Vec3,
    };
  });
}

describe('analyzeSession', () => {
  it('sessione ferma: nessuna curva, rate alto, qualita alta', () => {
    const result = analyzeSession(synthetic({ seconds: 5 }), { startedAtMs: 0 });

    expect(result.metrics.turnCount).toBe(0);
    expect(result.metrics.rateHz).toBeCloseTo(FS, 1);
    expect(result.gapPct).toBeCloseTo(0, 6);
    expect(result.quality).toBe('high');
    expect(result.usedSamples).toBe(500);
    expect(result.metrics.turns).toEqual([]);
  });

  it('riconosce una curva a sinistra da yaw rate positivo', () => {
    // 30 gradi/s per 3 s = 90 gradi di rotazione.
    const result = analyzeSession(
      synthetic({ seconds: 6, yawRateRadS: Math.PI / 6, turnFromS: 1.5, turnToS: 4.5 })
    );

    expect(result.metrics.turnCount).toBe(1);
    expect(result.metrics.leftTurns).toBe(1);
    expect(result.metrics.rightTurns).toBe(0);
    expect(result.metrics.turns[0].side).toBe('left');
    expect(result.metrics.turns[0].durationS).toBeGreaterThan(2);
    expect(result.metrics.turns[0].turnAngleDeg).toBeGreaterThan(60);
  });

  it('marca qualita "low" con un buco lungo', () => {
    const samples = synthetic({ seconds: 6 });
    // Rimuove 0,8 s di campioni a meta': buco > 10% della durata.
    const withGap = samples.filter((s) => s.t < 2 || s.t >= 2.8);
    const result = analyzeSession(withGap);

    expect(result.gapPct).toBeGreaterThan(10);
    expect(result.quality).toBe('low');
    expect(result.metrics.turnCount).toBe(0);
    expect(Number.isNaN(result.metrics.slipMeanDeg)).toBe(true);
  });

  it('non lancia con dati insufficienti o sporchi', () => {
    expect(analyzeSession([]).quality).toBe('low');
    const dirty = analyzeSession([
      { t: 0, accel: [NaN, 0, 1], gyro: [0, 0, 0] },
      { t: 0.01, accel: [0, 0, 1], gyro: [0, 0, 0] },
      { t: 0.01, accel: [0, 0, 1], gyro: [0, 0, 0] },
    ]);
    // Resta un solo campione valido: non basta per una serie temporale.
    expect(dirty.usedSamples).toBe(0);
    expect(dirty.quality).toBe('low');
  });

  it('allinea il GPS e calcola il raggio all apice', () => {
    const startedAtMs = 1_700_000_000_000;
    const gps: GpsPoint[] = [
      { tMs: startedAtMs, speed: 10, heading: 0 },
      { tMs: startedAtMs + 6000, speed: 10, heading: 0 },
    ];
    const result = analyzeSession(
      synthetic({ seconds: 6, yawRateRadS: Math.PI / 6, turnFromS: 1.5, turnToS: 4.5 }),
      { gps, startedAtMs }
    );

    expect(result.metrics.turnCount).toBe(1);
    // r = v / |w| = 10 / (pi/6) = 19.1 m
    expect(result.metrics.turns[0].radiusM).toBeGreaterThan(17);
    expect(result.metrics.turns[0].radiusM).toBeLessThan(21);
    expect(Number.isFinite(result.metrics.radiusMeanM)).toBe(true);
  });
});
