/**
 * Merge offline di due registrazioni, una per gamba (due telefoni).
 *
 * Ogni telefono registra una sessione separata con ruolo `left` o `right`.
 * Qui le due serie di curve vengono allineate nel tempo assoluto (i timestamp
 * di sessione sono epoch ms, entrambi gli iPhone sono sincronizzati via rete)
 * e confrontate curva per curva:
 *
 * - simmetria dell'edge: differenza tra le due gambe all'apice (buona < 5°);
 * - carico esterno/interno: in curva a sinistra la gamba esterna è la destra;
 *   un buon livello carica ~2.3:1 (70/30), un avanzato ~4:1 (80/20);
 * - accordo sulla direzione: le due gambe devono sentire la stessa curva.
 *
 * Puro TypeScript: nessun import Expo/RN, testabile in Node.
 */

export type LegRole = 'left' | 'right';

export interface MergeLegTurn {
  side: 'left' | 'right';
  /** Secondi dall'inizio della sessione. */
  startS: number;
  endS: number;
  apexS: number;
  edgeAngleMaxDeg: number;
  loadApexG: number;
  durationS: number;
}

export interface MergeLeg {
  role: LegRole;
  /** Inizio sessione in epoch ms (meta.startedAt). */
  startedAtMs: number;
  turns: readonly MergeLegTurn[];
}

export interface MatchedTurn {
  /** Direzione concordata della curva. */
  side: 'left' | 'right';
  /** Secondi dall'inizio della sessione più antica. */
  apexS: number;
  /** Ritardo della seconda registrazione rispetto alla prima, secondi. */
  lagS: number;
  edgeLeftDeg: number;
  edgeRightDeg: number;
  edgeDiffDeg: number;
  loadLeftG: number;
  loadRightG: number;
  /** Carico sulla gamba esterna (positivo). */
  outerLoadG: number;
  /** Carico sulla gamba interna (positivo). */
  innerLoadG: number;
  /** Rapporto esterno/interno (NaN se interno ~0). */
  loadRatio: number;
  /** Durata della curva misurata dalla gamba sinistra, secondi. */
  durationLeftS: number;
  /** Durata della curva misurata dalla gamba destra, secondi. */
  durationRightS: number;
  /** Le due gambe concordano sulla direzione. */
  sideAgreement: boolean;
}

export interface MergeResult {
  matches: MatchedTurn[];
  leftTurnCount: number;
  rightTurnCount: number;
  /** % di curve abbinate rispetto alla gamba con meno curve. */
  matchRatePct: number;
  /** % di curve abbinate con la stessa direzione. */
  sideAgreementPct: number;
  edgeDiffMeanDeg: number;
  edgeDiffMaxDeg: number;
  loadRatioMean: number;
  durationDiffMeanS: number;
  quality: 'high' | 'low';
  warnings: string[];
}

export const MATCH_TOLERANCE_S = 0.7;

function mean(values: number[]): number {
  const valid = values.filter((value) => Number.isFinite(value));
  return valid.length > 0 ? valid.reduce((sum, value) => sum + value, 0) / valid.length : NaN;
}

function finiteMax(values: number[]): number {
  const valid = values.filter((value) => Number.isFinite(value));
  return valid.length > 0 ? Math.max(...valid) : NaN;
}

function absoluteApexS(leg: MergeLeg, turn: MergeLegTurn): number {
  return leg.startedAtMs / 1000 + turn.apexS;
}

/**
 * Unisce due registrazioni. Non lancia: con curve insufficienti restituisce
 * un risultato vuoto con `quality: "low"` e un avviso.
 */
export function mergeLegs(
  a: MergeLeg,
  b: MergeLeg,
  toleranceS: number = MATCH_TOLERANCE_S
): MergeResult {
  const t0S = Math.min(a.startedAtMs, b.startedAtMs) / 1000;
  const usedB = new Set<number>();
  const matches: MatchedTurn[] = [];

  for (const turnA of a.turns) {
    const apexA = absoluteApexS(a, turnA);
    let best = -1;
    let bestDelta = Infinity;
    for (let i = 0; i < b.turns.length; i += 1) {
      if (usedB.has(i)) {
        continue;
      }
      const delta = Math.abs(absoluteApexS(b, b.turns[i]) - apexA);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = i;
      }
    }
    if (best < 0 || bestDelta > toleranceS) {
      continue;
    }
    usedB.add(best);
    const turnB = b.turns[best];
    const apexB = absoluteApexS(b, turnB);

    // Ruolo left/right: in curva a sinistra la gamba esterna è la destra.
    const leftLoad = a.role === 'left' ? Math.abs(turnA.loadApexG) : Math.abs(turnB.loadApexG);
    const rightLoad = a.role === 'right' ? Math.abs(turnA.loadApexG) : Math.abs(turnB.loadApexG);
    const outerLoad = turnA.side === 'left' ? rightLoad : leftLoad;
    const innerLoad = turnA.side === 'left' ? leftLoad : rightLoad;
    const denominator = Math.min(outerLoad, innerLoad);
    const loadRatio = denominator > 0.05 ? Math.max(outerLoad, innerLoad) / denominator : NaN;

    const edgeLeft = a.role === 'left' ? turnA.edgeAngleMaxDeg : turnB.edgeAngleMaxDeg;
    const edgeRight = a.role === 'right' ? turnA.edgeAngleMaxDeg : turnB.edgeAngleMaxDeg;
    const durationLeft = a.role === 'left' ? turnA.durationS : turnB.durationS;
    const durationRight = a.role === 'right' ? turnA.durationS : turnB.durationS;

    matches.push({
      side: turnA.side,
      apexS: apexA - t0S,
      lagS: apexB - apexA,
      edgeLeftDeg: edgeLeft,
      edgeRightDeg: edgeRight,
      edgeDiffDeg: Math.abs(edgeLeft - edgeRight),
      loadLeftG: leftLoad,
      loadRightG: rightLoad,
      outerLoadG: outerLoad,
      innerLoadG: innerLoad,
      loadRatio,
      durationLeftS: durationLeft,
      durationRightS: durationRight,
      sideAgreement: turnA.side === turnB.side,
    });
  }

  const leftTurnCount = a.turns.length;
  const rightTurnCount = b.turns.length;
  const reference = Math.min(leftTurnCount, rightTurnCount);
  const matchRatePct = reference > 0 ? (100 * matches.length) / reference : 0;
  const agreements = matches.filter((match) => match.sideAgreement).length;
  const sideAgreementPct = matches.length > 0 ? (100 * agreements) / matches.length : 0;
  const edgeDiffMeanDeg = mean(matches.map((match) => match.edgeDiffDeg));
  const edgeDiffMaxDeg = finiteMax(matches.map((match) => match.edgeDiffDeg));
  const loadRatioMean = mean(matches.map((match) => match.loadRatio));
  const durationDiffMeanS = mean(
    matches.map((match) => Math.abs(match.durationLeftS - match.durationRightS))
  );

  const warnings: string[] = [];
  if (matches.length === 0) {
    warnings.push(
      'Nessuna curva abbinata: le due registrazioni non si sovrappongono. Devono partire insieme.'
    );
  } else if (matchRatePct < 60) {
    warnings.push(
      `Solo ${matchRatePct.toFixed(0)}% di curve abbinate: controlla che i due telefoni abbiano registrato nello stesso momento.`
    );
  }
  if (matches.length > 1 && sideAgreementPct < 80) {
    warnings.push(
      'Le due gambe spesso non concordano sulla direzione: forse i ruoli sinistra/destra sono invertiti.'
    );
  }
  if (Number.isFinite(edgeDiffMeanDeg) && edgeDiffMeanDeg > 5) {
    warnings.push(
      `Simmetria da migliorare: ${edgeDiffMeanDeg.toFixed(1)}° medi di differenza tra le gambe (ottimo sotto 2°).`
    );
  }
  if (Number.isFinite(loadRatioMean) && loadRatioMean < 1.5) {
    warnings.push(
      'Carico quasi bilanciato tra le gambe: sulla neve l’esterno dovrebbe lavorare di più.'
    );
  }

  const quality: MergeResult['quality'] =
    matches.length >= 2 && matchRatePct >= 60 && sideAgreementPct >= 80 ? 'high' : 'low';

  return {
    matches,
    leftTurnCount,
    rightTurnCount,
    matchRatePct,
    sideAgreementPct,
    edgeDiffMeanDeg,
    edgeDiffMaxDeg,
    loadRatioMean,
    durationDiffMeanS,
    quality,
    warnings,
  };
}
