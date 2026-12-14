import { fractionIn, inRecommended, METRIC_RANGES } from '../ranges';

describe('ranges', () => {
  test('fractionIn mappa il valore sulla scala e limita a 0..1', () => {
    expect(fractionIn(0, [0, 100])).toBe(0);
    expect(fractionIn(50, [0, 100])).toBe(0.5);
    expect(fractionIn(150, [0, 100])).toBe(1);
    expect(fractionIn(-5, [0, 100])).toBe(0);
    expect(fractionIn(Number.NaN, [0, 100])).toBe(0);
    expect(fractionIn(5, [10, 10])).toBe(0);
  });

  test('inRecommended distingue dentro e fuori la banda verde', () => {
    const rate = METRIC_RANGES.rateHz;
    expect(inRecommended(100, rate)).toBe(true);
    expect(inRecommended(90, rate)).toBe(true);
    expect(inRecommended(110, rate)).toBe(true);
    expect(inRecommended(89.9, rate)).toBe(false);
    expect(inRecommended(16, rate)).toBe(false);
    expect(inRecommended(Number.NaN, rate)).toBe(false);
  });

  test('ogni range ha una spiegazione e estremi coerenti', () => {
    for (const [key, range] of Object.entries(METRIC_RANGES)) {
      expect(range.hint).toBeTruthy();
      expect(range.domain[1]).toBeGreaterThan(range.domain[0]);
      expect(range.good[0]).toBeGreaterThanOrEqual(range.domain[0]);
      expect(range.good[1]).toBeLessThanOrEqual(range.domain[1]);
      expect(range.good[1]).toBeGreaterThan(range.good[0]);
      expect(key.length).toBeGreaterThan(0);
    }
  });
});
