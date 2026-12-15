import { sessionSummaryFromExport } from '../export-schema';
import type { CurveExport } from '../export-schema';
import {
  exportFileBaseName,
  isMergedSession,
  mergedSessionTitle,
  sanitizeFileBaseName,
  sessionDisplayTitle,
} from '../session-display';
import { turnStats } from '../serialize';
import type { SessionMeta, SessionTurn } from '../session-types';

function turn(overrides: Partial<SessionTurn>): SessionTurn {
  return {
    index: 1,
    side: 'left',
    tStart: 0,
    tEnd: 1,
    apexT: 0.5,
    durationS: 1,
    turnAngleDeg: 60,
    edgeAngleMeanDeg: 20,
    edgeAngleMaxDeg: 30,
    edgeChangeDegS: 10,
    slipApexDeg: null,
    radiusM: null,
    loadApexG: null,
    loadMaxG: null,
    vibrationG2: null,
    carving: false,
    ...overrides,
  };
}

describe('turnStats (sessioni importate)', () => {
  it('carving n/d quando lo slip non e misurabile, non 0%', () => {
    const stats = turnStats([turn({}), turn({ slipApexDeg: null })]);
    expect(Number.isNaN(stats.carvingPercent)).toBe(true);
    expect(Number.isNaN(stats.slipMeanDeg)).toBe(true);
  });

  it('carving solo sulle curve con slip misurato', () => {
    const stats = turnStats([
      turn({ slipApexDeg: 3, carving: true }),
      turn({ slipApexDeg: 20, carving: false }),
      turn({ slipApexDeg: null, carving: false }),
    ]);
    expect(stats.carvingPercent).toBe(50);
  });

  it('slip medio come media dei moduli, come nel motore live', () => {
    const stats = turnStats([
      turn({ slipApexDeg: -10 }),
      turn({ slipApexDeg: 20 }),
    ]);
    expect(stats.slipMeanDeg).toBe(15);
  });
});

describe('sessionSummaryFromExport', () => {
  it('conserva la velocita media dell export', () => {
    const data = {
      dataQuality: { sampleCount: 100, gapPct: 0 },
      summary: { durationS: 10, rateHz: 100, gapCount: 0, gapDurationS: 0, speedMeanKmh: 33.5 },
    } as unknown as CurveExport;
    expect(sessionSummaryFromExport(data).speedMeanKmh).toBe(33.5);
  });
});

describe('titoli sessione', () => {
  const base = {
    schemaVersion: 1,
    id: 'x',
    appVersion: '1',
    source: 'live',
    device: { model: null, osVersion: null, role: 'single' },
    startedAt: '2026-12-14T15:21:47.000Z',
    endedAt: null,
    status: 'complete',
    targetRateHz: 100,
    gps: false,
    calibration: null,
    syncMarkers: [],
    summary: null,
    turns: [],
  } as unknown as SessionMeta;

  it('unione: titolo canonico Sx + Dx con data', () => {
    expect(mergedSessionTitle(base.startedAt)).toContain('Unione gambe Sx + Dx');
    const merged: SessionMeta = { ...base, kind: 'merged', device: { model: null, osVersion: null, role: 'right' } };
    expect(isMergedSession(merged)).toBe(true);
    expect(sessionDisplayTitle(merged)).toContain('Unione gambe Sx + Dx');
  });

  it('legacy: unione salvata senza kind conta comunque come unita', () => {
    const legacy = {
      ...base,
      device: { model: null, osVersion: null, role: 'left' as const },
      merge: {
        otherSessionId: 'y',
        quality: 'low',
        matchRatePct: 75,
        sideAgreementPct: null,
        edgeDiffMeanDeg: null,
        edgeDiffMaxDeg: null,
        loadRatioMean: null,
        durationDiffMeanS: null,
        matchedTurns: 6,
        warnings: [],
        savedAt: '2026-12-14T15:30:00.000Z',
      },
    } as SessionMeta;
    expect(isMergedSession(legacy)).toBe(true);
    expect(sessionDisplayTitle(legacy)).toContain('Unione gambe');
  });

  it('nome personalizzato: vince su titolo automatico (singola e unione)', () => {
    const custom: SessionMeta = {
      ...base,
      title: 'Pista rossa — mattina',
      device: { model: null, osVersion: null, role: 'left' },
    };
    expect(sessionDisplayTitle(custom)).toBe('Pista rossa — mattina');
    const customMerged: SessionMeta = { ...custom, kind: 'merged' };
    expect(sessionDisplayTitle(customMerged)).toBe('Pista rossa — mattina');
  });

  it('nome file export dal titolo della sessione', () => {
    expect(sanitizeFileBaseName('Gamba destra · 15/12 20:50')).toBe('Gamba-destra-15-12-20-50');
    const named: SessionMeta = {
      ...base,
      title: 'Gamba destra · 15/12 20:50',
      device: { model: null, osVersion: null, role: 'right' },
    };
    expect(exportFileBaseName(named)).toBe('Gamba-destra-15-12-20-50');
    // Accenti e punteggiatura non rompono il nome file.
    expect(sanitizeFileBaseName('Pista rossa — metà mattina!')).toBe('Pista-rossa-meta-mattina');
  });

  it('singola con ruolo: titolo con gamba e data', () => {
    const single: SessionMeta = {
      ...base,
      device: { model: null, osVersion: null, role: 'left' },
    };
    expect(isMergedSession(single)).toBe(false);
    expect(sessionDisplayTitle(single)).toContain('Gamba sinistra');
  });
});
