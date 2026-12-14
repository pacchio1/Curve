/**
 * Suggerimenti "terra terra" a partire dalle metriche di una sessione.
 *
 * Puro TypeScript: nessun import Expo/RN. Ogni regola produce al massimo un
 * consiglio, i più importanti (qualità del dato) vengono prima. Le soglie sono
 * quelle di `ranges.ts`: non validate sulla neve, quindi il tono resta
 * prudente ("prova", "cerca di"), mai prescrittivo.
 */

export type TipTone = 'good' | 'info' | 'warn';

export interface Tip {
  tone: TipTone;
  text: string;
}

export interface TipInputs {
  turnCount: number;
  carvingPercent: number;
  /** Slip medio (segno ignorato). */
  slipMeanDeg: number;
  loadPeakG: number;
  edgeAngleMaxDeg: number;
  /** Durata media delle curve, secondi. */
  turnDurationS: number;
  /** Raggio medio, metri (NaN se serve GPS). */
  radiusMeanM: number;
  rateHz: number;
  gapPct: number;
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function round(value: number): number {
  return Math.round(value);
}

/**
 * @param maxTips numero massimo di consigli restituiti (default 4)
 */
export function tipsForMetrics(input: TipInputs, maxTips = 4): Tip[] {
  const tips: Tip[] = [];

  // 1. Qualità del dato: senza campioni le altre metriche sono sospette.
  if (finite(input.gapPct) && input.gapPct > 5) {
    tips.push({
      tone: 'warn',
      text: `Buchi nel segnale (${round(input.gapPct)}%): tieni l'app in background con permesso “Sempre” e lo schermo bloccato.`,
    });
  } else if (finite(input.rateHz) && input.rateHz > 0 && input.rateHz < 80) {
    tips.push({
      tone: 'warn',
      text: `Rate basso (${round(input.rateHz)} Hz): i sensori arrivano a singhiozzo, le metriche perdono precisione.`,
    });
  }

  // 2. Nessuna curva: il resto dei consigli non avrebbe senso.
  if (input.turnCount === 0) {
    tips.push({
      tone: 'info',
      text: 'Nessuna curva rilevata: registra mentre scii (o cammina facendo cambi di direzione netti) e riprova.',
    });
    return tips.slice(0, maxTips);
  }

  // 3. Slip: il principale indicatore di sci che scivola di lato.
  const slip = Math.abs(input.slipMeanDeg);
  if (finite(slip)) {
    if (slip > 10) {
      tips.push({
        tone: 'warn',
        text: `Slip alto (${round(slip)}°): gli sci scivolano di lato invece di tagliare (derapata). Cerca di prendere lo spigolo prima, all'ingresso della curva, e di chiudere il raggio con la gamba esterna.`,
      });
    } else if (slip > 5) {
      tips.push({
        tone: 'info',
        text: `Slip medio (${round(slip)}°): una parte della curva scivola ancora di lato. Prova a mantenere la pressione costante sullo spigolo.`,
      });
    }
  }

  // 4. Quante curve sono condotte.
  if (finite(input.carvingPercent) && input.carvingPercent < 60) {
    tips.push({
      tone: 'info',
      text: 'Meno della metà delle curve è condotta: lavora sulla presa di spigolo in ingresso invece di ruotare il busto.',
    });
  }

  // 5. Carico.
  if (finite(input.loadPeakG)) {
    if (input.loadPeakG < 1.1) {
      tips.push({
        tone: 'info',
        text: 'Carico basso in curva: spingi di più sulla gamba esterna per far lavorare lo sci.',
      });
    } else if (input.loadPeakG > 2.6) {
      tips.push({
        tone: 'info',
        text: 'Carico molto alto: ottima pressione, ma attenzione a gambe e schiena su neve dura.',
      });
    }
  }

  // 6. Inclinazione.
  if (finite(input.edgeAngleMaxDeg) && input.edgeAngleMaxDeg > 0 && input.edgeAngleMaxDeg < 30) {
    tips.push({
      tone: 'info',
      text: 'Poca inclinazione: aumenta l’angolo di spigolo durante la curva, senza piegare il busto.',
    });
  }

  // 7. Ritmo.
  if (finite(input.turnDurationS) && input.turnDurationS > 0) {
    if (input.turnDurationS < 1.2) {
      tips.push({
        tone: 'info',
        text: 'Curve molto corte: prova un ritmo più lungo per controllare meglio la presa di spigolo.',
      });
    } else if (input.turnDurationS > 3.5) {
      tips.push({
        tone: 'info',
        text: 'Curve lunghe: se gli sci scivolano, cerca più rapidità nel cambio di spigolo.',
      });
    }
  }

  // 8. Raggio (solo con GPS).
  if (finite(input.radiusMeanM) && input.radiusMeanM > 0) {
    if (input.radiusMeanM < 8) {
      tips.push({
        tone: 'info',
        text: `Raggio medio stretto (${input.radiusMeanM.toFixed(1)} m): buono per curve corte, ma verifica che lo sci non scivoli.`,
      });
    } else if (input.radiusMeanM > 25) {
      tips.push({
        tone: 'info',
        text: `Raggio medio ampio (${input.radiusMeanM.toFixed(1)} m): tipico di GS. Se volevi curve corte, chiudi di più la traiettoria.`,
      });
    }
  }

  if (tips.length === 0) {
    tips.push({
      tone: 'good',
      text: 'Tutto nei range consigliati: continua così!',
    });
  }

  return tips.slice(0, maxTips);
}
