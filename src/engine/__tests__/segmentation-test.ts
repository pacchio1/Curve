import { segmentTurns } from '../segmentation';

const FS = 100;
const build = (durationS: number, yaw: (t: number) => number) => {
  const n = Math.round(durationS * FS);
  const t = Array.from({ length: n }, (_, i) => i / FS);
  const yawRate = t.map(yaw);
  return { t, yawRate };
};

const OPTS = {
  enterRadS: 0.35,
  exitRadS: 0.12,
  minDurationS: 0.8,
  minAngleDeg: 15,
  mergeGapS: 0.5,
};

describe('segmentazione curve', () => {
  test('due curve una sinistra e una destra', () => {
    const { t, yawRate } = build(8, (s) => {
      if (s >= 1 && s < 3) return 1; // sinistra
      if (s >= 4 && s < 6) return -1; // destra
      return 0;
    });
    const turns = segmentTurns(t, yawRate, OPTS);
    expect(turns).toHaveLength(2);
    expect(turns[0].side).toBe('left');
    expect(turns[1].side).toBe('right');
    expect(turns[0].turnAngleDeg).toBeGreaterThan(100);
    expect(turns[0].turnAngleDeg).toBeLessThan(120);
    expect(turns[1].startIndex).toBeGreaterThan(turns[0].endIndex);
  });

  test('rumore sotto la soglia non crea curve', () => {
    const { t, yawRate } = build(5, (s) => 0.2 * Math.sin(s * 10));
    expect(segmentTurns(t, yawRate, OPTS)).toHaveLength(0);
  });

  test('scarta le curve troppo brevi', () => {
    const { t, yawRate } = build(3, (s) => (s >= 1 && s < 1.2 ? 1 : 0));
    expect(segmentTurns(t, yawRate, OPTS)).toHaveLength(0);
  });

  test('fonde due archi ravvicinati dello stesso lato', () => {
    const { t, yawRate } = build(6, (s) => {
      if (s >= 1 && s < 2) return 1;
      if (s >= 2.3 && s < 3.3) return 1; // pausa 0.3 s < mergeGap
      return 0;
    });
    const turns = segmentTurns(t, yawRate, OPTS);
    expect(turns).toHaveLength(1);
    expect(turns[0].endIndex).toBeGreaterThan(turns[0].startIndex + 150);
  });
});
