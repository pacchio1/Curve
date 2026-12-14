import { tipsForMetrics, type TipInputs } from '../tips';

const base: TipInputs = {
  turnCount: 6,
  carvingPercent: 70,
  slipMeanDeg: 3,
  loadPeakG: 1.8,
  edgeAngleMaxDeg: 45,
  turnDurationS: 2.1,
  radiusMeanM: Number.NaN,
  rateHz: 100,
  gapPct: 0,
};

describe('tipsForMetrics', () => {
  test('tutto nei range: consiglio positivo', () => {
    const tips = tipsForMetrics(base);
    expect(tips).toHaveLength(1);
    expect(tips[0].tone).toBe('good');
  });

  test('buchi e rate basso hanno la priorita', () => {
    const tips = tipsForMetrics({ ...base, gapPct: 30, rateHz: 16, slipMeanDeg: 25 });
    expect(tips[0].tone).toBe('warn');
    expect(tips[0].text).toContain('Buchi');
    expect(tips[1].text).toContain('Slip');
  });

  test('rate basso senza buchi', () => {
    const tips = tipsForMetrics({ ...base, rateHz: 16 });
    expect(tips[0].text).toContain('Rate basso');
  });

  test('nessuna curva: solo qualita e invito a riprovare', () => {
    const tips = tipsForMetrics({ ...base, turnCount: 0, carvingPercent: 0 });
    expect(tips.some((tip) => tip.text.includes('Nessuna curva'))).toBe(true);
    expect(tips.some((tip) => tip.text.includes('Tutto nei range'))).toBe(false);
  });

  test('slip alto e carving basso producono consigli specifici', () => {
    const tips = tipsForMetrics({ ...base, slipMeanDeg: -18, carvingPercent: 20 });
    expect(tips.some((tip) => tip.text.includes('Slip alto'))).toBe(true);
    expect(tips.some((tip) => tip.text.includes('Meno della metà'))).toBe(true);
  });

  test('rispetta il numero massimo di consigli', () => {
    const tips = tipsForMetrics(
      {
        ...base,
        gapPct: 20,
        slipMeanDeg: 20,
        carvingPercent: 0,
        loadPeakG: 0.4,
        edgeAngleMaxDeg: 10,
        turnDurationS: 0.5,
        radiusMeanM: 3,
      },
      3
    );
    expect(tips).toHaveLength(3);
  });

  test('raggio fuori range solo se disponibile', () => {
    expect(tipsForMetrics({ ...base, radiusMeanM: 40 }).some((tip) => tip.text.includes('Raggio'))).toBe(true);
    expect(tipsForMetrics({ ...base, radiusMeanM: Number.NaN }).some((tip) => tip.text.includes('Raggio'))).toBe(false);
  });
});
