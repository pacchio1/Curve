import {
  analyzeSession,
  estimateWorldHeadingOffset,
  interpolateHeadingAtTimes,
  type AnalyzeSample,
  type GpsPoint,
} from '../pipeline';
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

  it('interpola l heading srotolando il giro (350 -> 10 passa per 0, non 180)', () => {
    const values = interpolateHeadingAtTimes(
      [
        { t: 0, value: 350 },
        { t: 2, value: 10 },
      ],
      [0, 1, 2]
    );
    expect(values[0]).toBeCloseTo(350, 6);
    expect(values[1]).toBeCloseTo(0, 6);
    expect(values[2]).toBeCloseTo(10, 6);
  });

  it('stima l offset di yaw tra frame mondo e heading GPS (media circolare)', () => {
    const identity = [
      [1, 0, 0, 0],
      [1, 0, 0, 0],
    ] as [number, number, number, number][];
    const offset = estimateWorldHeadingOffset(identity, [0, 90]);
    expect((offset * 180) / Math.PI).toBeCloseTo(45, 6);
    expect(Number.isNaN(estimateWorldHeadingOffset(identity, [NaN]))).toBe(true);
  });

  it('raggio NaN sotto la velocita minima', () => {
    const startedAtMs = 1_700_000_000_000;
    const gps: GpsPoint[] = [
      { tMs: startedAtMs, speed: 1, heading: 0 },
      { tMs: startedAtMs + 6000, speed: 1, heading: 0 },
    ];
    const result = analyzeSession(
      synthetic({ seconds: 6, yawRateRadS: Math.PI / 6, turnFromS: 1.5, turnToS: 4.5 }),
      { gps, startedAtMs }
    );
    expect(result.metrics.turns[0].radiusM).toBeNaN();
  });

  it('ordina i campioni disordinati invece di scartarli', () => {
    const samples = synthetic({ seconds: 6, yawRateRadS: Math.PI / 6, turnFromS: 1.5, turnToS: 4.5 });
    const reversed = [...samples].reverse();
    const result = analyzeSession(reversed);
    expect(result.usedSamples).toBe(samples.length);
    expect(result.metrics.turnCount).toBe(1);
  });

  it('la velocita media esclude i fermi (media in movimento)', () => {
    const startedAtMs = 1_700_000_000_000;
    const gps: GpsPoint[] = [
      { tMs: startedAtMs, speed: 0, heading: 0 },
      { tMs: startedAtMs + 3000, speed: 0, heading: 0 },
      { tMs: startedAtMs + 6000, speed: 10, heading: 0 },
    ];
    const result = analyzeSession(synthetic({ seconds: 6 }), { gps, startedAtMs });
    // Interpolazione: ~0 fino a 3 s, poi rampa a 10. La media su tutta la
    // sessione sarebbe ~2.5 m/s; escludendo i fermi resta la rampa: ~5.5 m/s.
    expect(result.metrics.speedMeanMps).toBeGreaterThan(5);
    expect(result.metrics.speedMeanMps).toBeLessThan(6);
  });

  it('vibrazione misurata sul segnale grezzo, non dopo il passa-basso 18 Hz', () => {
    // 3 s, curva da 1.5 a 4.5 s, accelerazione verticale oscillante a 30 Hz.
    const samples = Array.from({ length: 600 }, (_, i) => {
      const t = i / FS;
      const inTurn = t >= 1.5 && t < 4.5;
      return {
        t,
        accel: [
          0,
          0,
          1 + (inTurn ? 0.5 * Math.sin(2 * Math.PI * 30 * t) : 0),
        ] as Vec3,
        gyro: [0, 0, inTurn ? Math.PI / 6 : 0] as Vec3,
      };
    });
    const result = analyzeSession(samples);
    expect(result.metrics.turnCount).toBe(1);
    // Atteso ~ (0.5^2)/2 = 0.125 g^2 nella banda; col passa-basso a monte
    // scenderebbe sotto 0.05.
    expect(result.metrics.turns[0].vibrationG2).toBeGreaterThan(0.06);
  });

  it('GPS fermo che vaga entro l accuratezza: nessuna velocita/heading inventati', () => {
    const startedAtMs = 1_700_000_000_000;
    // Da fermo in casa: i fix vagano di ~10 m con accuratezza 30 m.
    // Senza cancello su accuratezza nascerebbero heading e velocita' spurie.
    const gps: GpsPoint[] = [
      { tMs: startedAtMs, lat: 45, lon: 7, speed: -1, heading: -1, accuracy: 30 },
      { tMs: startedAtMs + 3000, lat: 45.00009, lon: 7.00005, speed: -1, heading: -1, accuracy: 30 },
      { tMs: startedAtMs + 6000, lat: 45.00002, lon: 7.0001, speed: -1, heading: -1, accuracy: 30 },
    ];
    const result = analyzeSession(
      synthetic({ seconds: 6, yawRateRadS: Math.PI / 6, turnFromS: 1.5, turnToS: 4.5 }),
      { gps, startedAtMs }
    );
    expect(Number.isNaN(result.metrics.speedMeanMps)).toBe(true);
    expect(result.metrics.turns[0].slipApexDeg).toBeNaN();
    expect(Number.isNaN(result.metrics.carvingPercent)).toBe(true);
  });

  it('la pausa non conta come buco ne abbassa il rate', () => {
    const samples = synthetic({ seconds: 6 });
    // 2 s di pausa: i campioni mancano ma l'intervallo e dichiarato.
    const withPause = samples.filter((s) => s.t < 2 || s.t >= 4);
    const result = analyzeSession(withPause, { pauses: [{ startS: 2, endS: 4 }] });

    expect(result.gapPct).toBeCloseTo(0, 6);
    expect(result.metrics.rateHz).toBeCloseTo(FS, 1);
    expect(result.quality).toBe('high');
  });

  it('ricava la velocita dai fix GPS quando speed manca (-1)', () => {
    const startedAtMs = 1_700_000_000_000;
    // ~50 m in 5 s verso nord = ~10 m/s, ma iOS da' speed = -1.
    const gps: GpsPoint[] = [
      { tMs: startedAtMs, lat: 45, lon: 7, speed: -1, heading: -1 },
      { tMs: startedAtMs + 5000, lat: 45.00045, lon: 7, speed: -1, heading: -1 },
    ];
    const result = analyzeSession(synthetic({ seconds: 6 }), { gps, startedAtMs });

    expect(result.metrics.speedMeanMps).toBeGreaterThan(8);
    expect(result.metrics.speedMeanMps).toBeLessThan(12);
  });
});
