/**
 * Statistiche di un flusso di campioni con timestamp monotoni (secondi).
 *
 * Puro TypeScript: niente Expo/React Native, cosi' si testa in Node.
 * Serve alla schermata di registrazione per mostrare rate effettivo, buchi
 * e qualita' del segnale in tempo reale.
 */

export interface StreamStatsOptions {
  /** Frequenza attesa, in Hz. Usata per la soglia di buco. Default 100. */
  targetHz?: number;
  /** Un buco e' un intervallo > gapFactor / targetHz. Default 3 (30 ms a 100 Hz). */
  gapFactor?: number;
  /** Finestra mobile per il rate "istantaneo", in secondi. Default 5. */
  windowS?: number;
}

export interface StreamStatsSnapshot {
  /** Numero di campioni accettati. */
  samples: number;
  /** Tempo trascorso dal primo campione, in secondi. */
  elapsedS: number;
  /** Rate sulla finestra recente, in Hz (0 se non ci sono abbastanza campioni). */
  rateHz: number;
  /** Rate medio dall'inizio, in Hz. */
  meanRateHz: number;
  /** Numero di buchi rilevati. */
  gapCount: number;
  /** Durata totale dei buchi, in secondi. */
  gapDurationS: number;
  /** Percentuale del tempo passata dentro un buco (0-100). */
  gapPct: number;
  /** Buco piu' lungo osservato, in secondi. */
  maxGapS: number;
}

export class StreamStats {
  private readonly targetHz: number;
  private readonly gapFactor: number;
  private readonly windowS: number;

  private firstT: number | null = null;
  private lastT: number | null = null;
  private samples = 0;
  private gapCount = 0;
  private gapDurationS = 0;
  private maxGapS = 0;
  private recent: number[] = [];

  constructor(options: StreamStatsOptions = {}) {
    this.targetHz = options.targetHz && options.targetHz > 0 ? options.targetHz : 100;
    this.gapFactor = options.gapFactor && options.gapFactor > 0 ? options.gapFactor : 3;
    this.windowS = options.windowS && options.windowS > 0 ? options.windowS : 5;
    this.recent = [];
  }

  /** Aggiunge un timestamp (secondi, monotono crescente). */
  push(t: number): void {
    if (!Number.isFinite(t)) {
      return;
    }

    if (this.firstT === null || this.lastT === null) {
      this.firstT = t;
      this.lastT = t;
      this.samples = 1;
      this.recent = [t];
      return;
    }

    // Timestamp fuori ordine o clock riavviato: ignora, non falsare le statistiche.
    if (t <= this.lastT) {
      return;
    }

    const dt = t - this.lastT;
    const gapThreshold = this.gapFactor / this.targetHz;
    if (dt > gapThreshold) {
      this.gapCount += 1;
      this.gapDurationS += dt;
      if (dt > this.maxGapS) {
        this.maxGapS = dt;
      }
    }

    this.lastT = t;
    this.samples += 1;
    this.recent.push(t);

    // Mantieni solo la finestra recente (con almeno due punti).
    const cutoff = t - this.windowS;
    let drop = 0;
    while (drop < this.recent.length - 2 && this.recent[drop] < cutoff) {
      drop += 1;
    }
    if (drop > 0) {
      this.recent.splice(0, drop);
    }
  }

  /**
   * Esclude un intervallo di pausa: il prossimo campione non conta come buco
   * e il rate recente non crolla.
   */
  skipPause(dtS: number): void {
    if (!(dtS > 0) || this.lastT === null) {
      return;
    }
    this.lastT += dtS;
    for (let i = 0; i < this.recent.length; i += 1) {
      this.recent[i] += dtS;
    }
  }

  /** Istantanea corrente. `now` (secondi) permette di misurare anche i silenzi. */
  snapshot(now?: number): StreamStatsSnapshot {
    if (this.firstT === null || this.lastT === null) {
      return {
        samples: 0,
        elapsedS: 0,
        rateHz: 0,
        meanRateHz: 0,
        gapCount: 0,
        gapDurationS: 0,
        gapPct: 0,
        maxGapS: 0,
      };
    }

    const end = now !== undefined && Number.isFinite(now) && now > this.lastT ? now : this.lastT;
    const elapsedS = Math.max(0, end - this.firstT);
    const meanRateHz = elapsedS > 0 ? (this.samples - 1) / (this.lastT - this.firstT || 1) : 0;

    let rateHz = meanRateHz;
    if (this.recent.length >= 2) {
      const span = end - this.recent[0];
      if (span > 0.25) {
        rateHz = (this.recent.length - 1) / span;
      }
    }

    return {
      samples: this.samples,
      elapsedS,
      rateHz,
      meanRateHz,
      gapCount: this.gapCount,
      gapDurationS: this.gapDurationS,
      gapPct: elapsedS > 0 ? (this.gapDurationS / elapsedS) * 100 : 0,
      maxGapS: this.maxGapS,
    };
  }
}
