/**
 * Filtri e utilita' di segnale, senza dipendenze.
 * Tutte le funzioni sono pure: ricevono array e restituiscono array nuovi.
 */

/** Media mobile causale a finestra dispari (ritardo = (window-1)/2 campioni). */
export function movingAverage(xs: readonly number[], window: number): number[] {
  const w = Math.max(1, Math.floor(window));
  if (w === 1) {
    return [...xs];
  }
  const out: number[] = new Array(xs.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    count += 1;
    if (count > w) {
      sum -= xs[i - w];
      count = w;
    }
    out[i] = sum / count;
  }
  return out;
}

/**
 * Passa-basso IIR del primo ordine (RC).
 * alpha = dt / (RC + dt), con RC = 1 / (2 * pi * cutoffHz).
 */
export function lowPass(xs: readonly number[], cutoffHz: number, fs: number): number[] {
  if (cutoffHz <= 0 || fs <= 0) {
    return [...xs];
  }
  const dt = 1 / fs;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const alpha = dt / (rc + dt);
  const out: number[] = new Array(xs.length);
  let y = xs[0] ?? 0;
  for (let i = 0; i < xs.length; i++) {
    y += alpha * (xs[i] - y);
    out[i] = y;
  }
  return out;
}

/** Passa-alto complementare al passa-basso RC. */
export function highPass(xs: readonly number[], cutoffHz: number, fs: number): number[] {
  const lp = lowPass(xs, cutoffHz, fs);
  return xs.map((x, i) => x - lp[i]);
}

/** Potenza media del segnale (media dei quadrati). */
export function power(xs: readonly number[]): number {
  if (xs.length === 0) {
    return NaN;
  }
  let s = 0;
  for (const x of xs) {
    s += x * x;
  }
  return s / xs.length;
}

/**
 * Passa-banda biquad (RBJ cookbook), centro f0 e fattore Q.
 * Usato per isolare la banda di vibrazione 20-45 Hz.
 */
export function bandPass(xs: readonly number[], fs: number, f0: number, q: number): number[] {
  if (f0 <= 0 || f0 >= fs / 2 || q <= 0) {
    return [...xs];
  }
  const w0 = (2 * Math.PI * f0) / fs;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;
  const out: number[] = new Array(xs.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/**
 * Potenza della banda [fLow, fHigh] in unita' quadrate del segnale.
 * Due biquad in cascata (4o ordine) per una selettivita' decente a 100 Hz.
 * Con fs <= 2*fHigh la banda e' troncata a Nyquist.
 */
export function bandPower(
  xs: readonly number[],
  fs: number,
  fLow: number,
  fHigh: number,
): number {
  const nyquist = fs / 2;
  const hi = Math.min(fHigh, nyquist * 0.99);
  if (hi <= fLow) {
    return NaN;
  }
  const f0 = Math.sqrt(fLow * hi);
  const q = f0 / (hi - fLow);
  const once = bandPass(xs, fs, f0, q);
  return power(bandPass(once, fs, f0, q));
}

export interface Gap {
  /** Indice dell'ultimo campione prima del buco. */
  afterIndex: number;
  /** Durata del buco in secondi. */
  durationS: number;
}

/**
 * Trova i buchi in una serie di timestamp.
 * Un buco e' un intervallo > maxDtFactor * dt atteso.
 */
export function findGaps(
  timestamps: readonly number[],
  expectedFs: number,
  maxDtFactor = 3,
): Gap[] {
  if (timestamps.length < 2 || expectedFs <= 0) {
    return [];
  }
  const maxDt = maxDtFactor / expectedFs;
  const gaps: Gap[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    const dt = timestamps[i] - timestamps[i - 1];
    if (dt > maxDt) {
      gaps.push({ afterIndex: i - 1, durationS: dt });
    }
  }
  return gaps;
}

/** Rate effettivo in Hz: campioni / durata (0 se la durata non e' positiva). */
export function effectiveRate(sampleCount: number, durationS: number): number {
  return durationS > 0 ? (sampleCount - 1) / durationS : 0;
}

/**
 * Ricampiona su una griglia uniforme con interpolazione lineare.
 * Restituisce NaN nei punti che cadono dentro un buco oltre maxGapS.
 */
export function resampleLinear(
  timestamps: readonly number[],
  values: readonly number[],
  gridDt: number,
  maxGapS = 0.1,
): { t: number[]; values: number[] } {
  const t: number[] = [];
  const out: number[] = [];
  if (timestamps.length < 2) {
    return { t, values: out };
  }
  const start = timestamps[0];
  const end = timestamps[timestamps.length - 1];
  let j = 0;
  for (let g = start; g <= end; g += gridDt) {
    while (j < timestamps.length - 2 && timestamps[j + 1] < g) {
      j++;
    }
    const t0 = timestamps[j];
    const t1 = timestamps[j + 1];
    t.push(g);
    if (t1 - t0 > maxGapS) {
      out.push(NaN);
    } else if (t1 === t0) {
      out.push(values[j]);
    } else {
      const w = (g - t0) / (t1 - t0);
      out.push(values[j] * (1 - w) + values[j + 1] * w);
    }
  }
  return { t, values: out };
}

/** Media ignorando i NaN (NaN se non c'e' nessun valore valido). */
export function nanMean(xs: readonly number[]): number {
  const valid = xs.filter((x) => Number.isFinite(x));
  return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : NaN;
}

/** Massimo ignorando i NaN (NaN se non c'e' nessun valore valido). */
export function nanMax(xs: readonly number[]): number {
  let max = NaN;
  for (const x of xs) {
    if (Number.isFinite(x) && (!Number.isFinite(max) || x > max)) {
      max = x;
    }
  }
  return max;
}
