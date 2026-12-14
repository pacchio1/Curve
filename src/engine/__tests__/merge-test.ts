import { mergeLegs, type MergeLeg, type MergeLegTurn } from '../merge';

function turn(apexS: number, side: 'left' | 'right', edge: number, load: number): MergeLegTurn {
  return {
    side,
    startS: apexS - 0.8,
    endS: apexS + 0.8,
    apexS,
    edgeAngleMaxDeg: edge,
    loadApexG: load,
    durationS: 1.6,
  };
}

const START = 1_700_000_000_000;

function legs(overrides: Partial<MergeLeg>[] = [{}, {}]): [MergeLeg, MergeLeg] {
  const left: MergeLeg = {
    role: 'left',
    startedAtMs: START,
    turns: [
      turn(10, 'left', 40, 1.0),
      turn(15, 'right', 38, 2.0),
      turn(20, 'left', 42, 1.1),
    ],
    ...overrides[0],
  };
  const right: MergeLeg = {
    role: 'right',
    startedAtMs: START,
    turns: [
      turn(10.1, 'left', 41, 2.2),
      turn(15.2, 'right', 40, 1.0),
      turn(20.1, 'left', 44, 2.4),
    ],
    ...overrides[1],
  };
  return [left, right];
}

describe('mergeLegs', () => {
  test('abbina le curve e calcola simmetria e rapporto esterno/interno', () => {
    const [left, right] = legs();
    const result = mergeLegs(left, right);

    expect(result.matches).toHaveLength(3);
    expect(result.matchRatePct).toBe(100);
    expect(result.sideAgreementPct).toBe(100);
    expect(result.quality).toBe('high');
    expect(result.edgeDiffMeanDeg).toBeCloseTo(5 / 3, 5);
    expect(result.edgeDiffMaxDeg).toBe(2);

    // Curva a sinistra: esterno = destra (2.2 contro 1.0 interno).
    expect(result.matches[0].outerLoadG).toBeCloseTo(2.2, 6);
    expect(result.matches[0].innerLoadG).toBeCloseTo(1.0, 6);
    expect(result.matches[0].loadRatio).toBeCloseTo(2.2, 6);

    // Curva a destra: esterno = sinistra (2.0 contro 1.0).
    expect(result.matches[1].outerLoadG).toBeCloseTo(2.0, 6);
    expect(result.matches[1].loadRatio).toBeCloseTo(2.0, 6);

    expect(result.warnings).toEqual([]);
  });

  test('ignora curve fuori tolleranza e segnala la bassa copertura', () => {
    const [, right] = legs([{}, { startedAtMs: START + 60_000 }]);
    const result = mergeLegs(legs()[0], right);

    expect(result.matches).toHaveLength(0);
    expect(result.matchRatePct).toBe(0);
    expect(result.quality).toBe('low');
    expect(result.warnings[0]).toContain('Nessuna curva abbinata');
  });

  test('segnala direzioni discordanti (ruoli invertiti?)', () => {
    const [left] = legs();
    const right: MergeLeg = {
      role: 'right',
      startedAtMs: START,
      turns: [turn(10, 'right', 41, 2.2), turn(15, 'left', 40, 1.0), turn(20, 'right', 44, 2.4)],
    };
    const result = mergeLegs(left, right);
    expect(result.sideAgreementPct).toBe(0);
    expect(result.quality).toBe('low');
    expect(result.warnings.some((warning) => warning.includes('invertiti'))).toBe(true);
  });

  test('non lancia con una gamba vuota', () => {
    const [left] = legs();
    const result = mergeLegs(left, { role: 'right', startedAtMs: START, turns: [] });
    expect(result.matches).toHaveLength(0);
    expect(result.quality).toBe('low');
  });

  test('carico interno trascurabile: rapporto non calcolabile', () => {
    const [left] = legs();
    const right: MergeLeg = {
      role: 'right',
      startedAtMs: START,
      turns: [turn(10, 'left', 40, 0), turn(15, 'right', 40, 0), turn(20, 'left', 40, 0)],
    };
    const result = mergeLegs(left, right);
    expect(Number.isNaN(result.matches[0].loadRatio)).toBe(true);
  });
});
