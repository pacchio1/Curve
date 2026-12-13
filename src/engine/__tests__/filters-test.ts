import {
  bandPower,
  effectiveRate,
  findGaps,
  lowPass,
  movingAverage,
  nanMax,
  nanMean,
  resampleLinear,
} from '../filters';

const sine = (freq: number, fs: number, n: number, amp = 1) =>
  Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / fs));

describe('filtri', () => {
  test('media mobile a finestra 1 e identita', () => {
    expect(movingAverage([1, 2, 3], 1)).toEqual([1, 2, 3]);
  });

  test('media mobile smorza un gradino', () => {
    const out = movingAverage([0, 0, 10, 10, 10], 3);
    expect(out[2]).toBeCloseTo(10 / 3, 6);
    expect(out[4]).toBeCloseTo(10, 6);
  });

  test('passa-basso attenua un segnale ad alta frequenza', () => {
    const fs = 100;
    const sig = sine(40, fs, 500);
    const out = lowPass(sig, 5, fs);
    const tail = out.slice(250);
    const amp = Math.max(...tail.map(Math.abs));
    expect(amp).toBeLessThan(0.2);
  });

  test('bandPower distingue 30 Hz da 2 Hz', () => {
    const fs = 100;
    // Il passa-banda IIR del primo ordine attenua: conta il rapporto, non il valore assoluto.
    const p30 = bandPower(sine(30, fs, 1000), fs, 20, 45);
    const p2 = bandPower(sine(2, fs, 1000), fs, 20, 45);
    expect(p30).toBeGreaterThan(0.05);
    expect(p2).toBeLessThan(0.002);
    expect(p30 / p2).toBeGreaterThan(50);
  });

  test('bandPower e NaN se la banda sta sopra Nyquist', () => {
    expect(bandPower(sine(10, 100, 100), 100, 60, 80)).toBeNaN();
  });

  test('findGaps trova un buco di 0,48 s', () => {
    const t = [0, 0.01, 0.02, 0.5, 0.51];
    const gaps = findGaps(t, 100);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].afterIndex).toBe(2);
    expect(gaps[0].durationS).toBeCloseTo(0.48, 9);
  });

  test('rate effettivo', () => {
    expect(effectiveRate(101, 1)).toBeCloseTo(100, 9);
    expect(effectiveRate(10, 0)).toBe(0);
  });

  test('resampleLinear restituisce NaN dentro un buco', () => {
    const t = [0, 0.01, 0.5, 0.51];
    const v = [0, 1, 2, 3];
    const r = resampleLinear(t, v, 0.01, 0.1);
    const idx = r.t.findIndex((x) => x > 0.02 && x < 0.5);
    expect(idx).toBeGreaterThan(-1);
    expect(r.values[idx]).toBeNaN();
  });

  test('nanMean e nanMax ignorano i NaN', () => {
    expect(nanMean([1, NaN, 3])).toBe(2);
    expect(nanMax([NaN, 5, 2])).toBe(5);
    expect(nanMean([NaN])).toBeNaN();
  });
});
