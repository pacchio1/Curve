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
  /**
   * Durata coperta dalla registrazione in secondi (puo' essere minore
   * dell'altra gamba se un telefono si e' spento/interrotto). Se assente,
   * si usa la fine dell'ultima curva.
   */
  durationS?: number;
}

/** Curva vista da una sola gamba: non abbinata all'altra registrazione. */
export interface UnmatchedTurn {
  /** Gamba che ha rilevato la curva. */
  leg: LegRole;
  side: 'left' | 'right';
  /** Secondi dall'inizio della sessione piu' antica. */
  apexS: number;
  durationS: number;
  edgeAngleMaxDeg: number;
  loadApexG: number;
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
  /** Curve viste solo dalla gamba sinistra / solo dalla destra. */
  unmatchedLeft: UnmatchedTurn[];
  unmatchedRight: UnmatchedTurn[];
  leftTurnCount: number;
  rightTurnCount: number;
  /** % di curve abbinate rispetto alla gamba con meno curve. */
  matchRatePct: number;
  /**
   * % di curve abbinate rispetto alla gamba con piu' curve: con coperture
   * diverse (una registrazione piu' corta) e' il rapporto onesto; il
   * matchRatePct su min() darebbe 100% anche se manca meta' registrazione.
   */
  coveragePct: number;
  /** Durata coperta da ciascuna gamba, secondi (0 se ignota). */
  leftCoverageS: number;
  rightCoverageS: number;
  /** Sovrapposizione temporale delle due coperture, secondi. */
  overlapS: number;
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

function coverageS(leg: MergeLeg): number {
  if (leg.durationS !== undefined && Number.isFinite(leg.durationS) && leg.durationS > 0) {
    return leg.durationS;
  }
  let end = 0;
  for (const turn of leg.turns) {
    if (Number.isFinite(turn.endS)) {
      end = Math.max(end, turn.endS);
    }
  }
  return end;
}

function toUnmatched(leg: LegRole, turn: MergeLegTurn, apexRelS: number): UnmatchedTurn {
  return {
    leg,
    side: turn.side,
    apexS: apexRelS,
    durationS: turn.durationS,
    edgeAngleMaxDeg: turn.edgeAngleMaxDeg,
    loadApexG: turn.loadApexG,
  };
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
  const usedA = new Set<number>();
  const matches: MatchedTurn[] = [];

  for (let indexA = 0; indexA < a.turns.length; indexA++) {
    const turnA = a.turns[indexA];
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
    usedA.add(indexA);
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

  // I conteggi seguono i ruoli, non l'ordine degli argomenti: a puo' essere
  // la gamba destra a seconda di quale telefono ospita l'unione.
  const leftLeg = a.role === 'left' ? a : b;
  const rightLeg = a.role === 'left' ? b : a;
  const leftTurnCount = leftLeg.turns.length;
  const rightTurnCount = rightLeg.turns.length;
  const reference = Math.min(leftTurnCount, rightTurnCount);
  const matchRatePct = reference > 0 ? (100 * matches.length) / reference : 0;
  const coverageReference = Math.max(leftTurnCount, rightTurnCount);
  const coveragePct = coverageReference > 0 ? (100 * matches.length) / coverageReference : 0;
  const agreements = matches.filter((match) => match.sideAgreement).length;
  const sideAgreementPct = matches.length > 0 ? (100 * agreements) / matches.length : 0;
  // La differenza di edge ha senso solo dove le gambe concordano sulla
  // direzione: con direzioni discordi confronteremmo curve diverse.
  const agreeing = matches.filter((match) => match.sideAgreement);
  const forEdgeDiff = agreeing.length > 0 ? agreeing : matches;
  const edgeDiffMeanDeg = mean(forEdgeDiff.map((match) => match.edgeDiffDeg));
  const edgeDiffMaxDeg = finiteMax(forEdgeDiff.map((match) => match.edgeDiffDeg));
  const loadRatioMean = mean(matches.map((match) => match.loadRatio));
  const durationDiffMeanS = mean(
    matches.map((match) => Math.abs(match.durationLeftS - match.durationRightS))
  );

  const unmatchedLeft: UnmatchedTurn[] = [];
  const unmatchedRight: UnmatchedTurn[] = [];
  a.turns.forEach((turn, index) => {
    if (!usedA.has(index)) {
      (a.role === 'left' ? unmatchedLeft : unmatchedRight).push(
        toUnmatched(a.role, turn, absoluteApexS(a, turn) - t0S)
      );
    }
  });
  b.turns.forEach((turn, index) => {
    if (!usedB.has(index)) {
      (b.role === 'left' ? unmatchedLeft : unmatchedRight).push(
        toUnmatched(b.role, turn, absoluteApexS(b, turn) - t0S)
      );
    }
  });

  const leftCoverageS = coverageS(leftLeg);
  const rightCoverageS = coverageS(rightLeg);
  const overlapStartS = Math.max(a.startedAtMs, b.startedAtMs) / 1000;
  const overlapEndS =
    Math.min(
      a.startedAtMs / 1000 + coverageS(a),
      b.startedAtMs / 1000 + coverageS(b)
    );
  const overlapS = Math.max(0, overlapEndS - overlapStartS);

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
  if (unmatchedLeft.length > 0 || unmatchedRight.length > 0) {
    warnings.push(
      `Confronto parziale: ${unmatchedLeft.length} curve solo Sx e ${unmatchedRight.length} solo Dx non sono abbinate (una registrazione si e' interrotta, ha avuto una pausa piu' lunga o una curva e' stata rilevata da un solo telefono).`
    );
  }
  if (leftCoverageS > 0 && rightCoverageS > 0) {
    const diffS = Math.abs(leftCoverageS - rightCoverageS);
    const longerS = Math.max(leftCoverageS, rightCoverageS);
    if (diffS > 2 && diffS > 0.2 * longerS) {
      warnings.push(
        `Coperture diverse: Sx ${(leftCoverageS).toFixed(0)} s, Dx ${(rightCoverageS).toFixed(0)} s. Sovrapposizione ${overlapS.toFixed(0)} s: la simmetria vale solo nella parte comune.`
      );
    }
  }
  if (leftTurnCount === 0 || rightTurnCount === 0) {
    const emptySide = leftTurnCount === 0 ? 'sinistra (Sx)' : 'destra (Dx)';
    warnings.push(
      `La gamba ${emptySide} non ha curve rilevate: confronto impossibile, controlla quella registrazione.`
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
    matches.length >= 2 && matchRatePct >= 60 && coveragePct >= 80 && sideAgreementPct >= 80
      ? 'high'
      : 'low';

  return {
    matches,
    unmatchedLeft,
    unmatchedRight,
    leftTurnCount,
    rightTurnCount,
    matchRatePct,
    coveragePct,
    leftCoverageS,
    rightCoverageS,
    overlapS,
    sideAgreementPct,
    edgeDiffMeanDeg,
    edgeDiffMaxDeg,
    loadRatioMean,
    durationDiffMeanS,
    quality,
    warnings,
  };
}
