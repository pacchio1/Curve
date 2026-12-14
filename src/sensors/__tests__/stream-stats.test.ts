import { StreamStats } from '../stream-stats';

function feed(stats: StreamStats, hz: number, seconds: number, start = 0): number {
  const step = 1 / hz;
  let t = start;
  const end = start + seconds;
  while (t <= end + 1e-9) {
    stats.push(t);
    t += step;
  }
  return t - step;
}

describe('StreamStats', () => {
  it('misura un flusso continuo a 100 Hz', () => {
    const stats = new StreamStats();
    feed(stats, 100, 2);
    const snapshot = stats.snapshot();

    expect(snapshot.samples).toBe(201);
    expect(snapshot.elapsedS).toBeCloseTo(2, 6);
    expect(snapshot.rateHz).toBeCloseTo(100, 3);
    expect(snapshot.meanRateHz).toBeCloseTo(100, 3);
    expect(snapshot.gapCount).toBe(0);
    expect(snapshot.gapPct).toBe(0);
  });

  it('rileva un buco di 0,5 s e ne conta la durata', () => {
    const stats = new StreamStats();
    const last = feed(stats, 100, 1);
    // Riprende dopo mezzo secondo di silenzio.
    feed(stats, 100, 1, last + 0.5);

    const snapshot = stats.snapshot();
    expect(snapshot.gapCount).toBe(1);
    expect(snapshot.gapDurationS).toBeCloseTo(0.5, 6);
    expect(snapshot.maxGapS).toBeCloseTo(0.5, 6);
    // Elapsed ~2.5 s: il buco pesa ~20%.
    expect(snapshot.gapPct).toBeGreaterThan(15);
    expect(snapshot.gapPct).toBeLessThan(25);
  });

  it('ignora timestamp fuori ordine o duplicati', () => {
    const stats = new StreamStats();
    stats.push(0);
    stats.push(0.01);
    stats.push(0.01);
    stats.push(0.005);

    const snapshot = stats.snapshot();
    expect(snapshot.samples).toBe(2);
    expect(snapshot.gapCount).toBe(0);
  });

  it('restituisce zero senza campioni', () => {
    const snapshot = new StreamStats().snapshot();
    expect(snapshot).toEqual({
      samples: 0,
      elapsedS: 0,
      rateHz: 0,
      meanRateHz: 0,
      gapCount: 0,
      gapDurationS: 0,
      gapPct: 0,
      maxGapS: 0,
    });
  });

  it('conta il silenzio finale quando si passa `now`', () => {
    const stats = new StreamStats();
    const last = feed(stats, 100, 1);
    const snapshot = stats.snapshot(last + 3);

    expect(snapshot.elapsedS).toBeCloseTo(4, 6);
    // Il rate nella finestra crolla: e' cosi' che si vede un blocco dei sensori.
    expect(snapshot.rateHz).toBeLessThan(30);
  });

  it('non considera buchi gli intervalli regolari con jitter', () => {
    const stats = new StreamStats({ targetHz: 100 });
    // 10 ms con jitter ±3 ms: sotto la soglia di 30 ms.
    let t = 0;
    for (let i = 0; i < 200; i += 1) {
      stats.push(t);
      t += 0.01 + (i % 2 === 0 ? 0.003 : -0.003);
    }
    expect(stats.snapshot().gapCount).toBe(0);
  });
});
