import { extractChannel, mergeChannels, suggestAccelUnit } from '../import/channels';
import { guessMapping, parseCsv, splitCsvLine, unitHint } from '../import/csv';
import { parseCurveExport } from '../import/json';

const PHYPHOX = [
  'Time (s),Gyroscope x (rad/s),Gyroscope y (rad/s),Gyroscope z (rad/s),Linear Acceleration x (m/s^2),Linear Acceleration y (m/s^2),Linear Acceleration z (m/s^2)',
  '0,0,0,0,0,0,9.81',
  '0.01,0,0,1.2,0,9.81,0.2',
  '0.02,0,0,1.2,0,9.81,0.2',
  '0.03,0,0,1.2,0,9.81,0.2',
].join('\n');

describe('parseCsv', () => {
  it('legge intestazione e righe', () => {
    const table = parseCsv(PHYPHOX);
    expect(table.headers).toHaveLength(7);
    expect(table.headers?.[0]).toBe('Time (s)');
    expect(table.rows).toHaveLength(4);
    expect(table.columnCount).toBe(7);
    expect(table.malformedRows).toBe(0);
  });

  it('riconosce il punto e virgola e la virgola decimale', () => {
    const table = parseCsv('t;ax;ay;az\n0;0,5;0;1\n0,01;0,5;0;1\n');
    expect(table.delimiter).toBe(';');
    expect(table.rows[1][1]).toBe('0,5');
  });

  it('scarta righe con numero di colonne diverso', () => {
    const table = parseCsv('a,b,c\n1,2,3\n4,5\n6,7,8\n');
    expect(table.rows).toHaveLength(2);
    expect(table.malformedRows).toBe(1);
  });

  it('rispetta le virgolette', () => {
    expect(splitCsvLine('"a,b",2', ',')).toEqual(['a,b', '2']);
    expect(splitCsvLine('"a""b",2', ',')).toEqual(['a"b', '2']);
  });
});

describe('guessMapping', () => {
  it('trova le colonne phyphox per accel e giro', () => {
    const table = parseCsv(PHYPHOX);
    const accel = guessMapping(table.headers, 'phyphox.csv', 'accel');
    const gyro = guessMapping(table.headers, 'phyphox.csv', 'gyro');
    expect(accel).toEqual({ time: 0, x: 4, y: 5, z: 6 });
    expect(gyro).toEqual({ time: 0, x: 1, y: 2, z: 3 });
    expect(unitHint(table.headers)).toEqual({ accel: 'mps2', gyro: 'rad' });
  });

  it('usa il nome file per le colonne x/y/z di Sensor Logger', () => {
    const table = parseCsv('time,seconds_elapsed,z,y,x\n0,0,0,0,1\n0.01,0.01,0,0,1\n0.02,0.02,0,0,1\n');
    const mapping = guessMapping(table.headers, 'Accelerometer.csv', 'accel');
    expect(mapping.time).toBe(0);
    expect([mapping.x, mapping.y, mapping.z]).toEqual([4, 3, 2]);
  });

  it('non inventa colonne senza indizi', () => {
    const table = parseCsv('a,b,c\n1,2,3\n4,5,6\n');
    expect(guessMapping(table.headers, 'dati.csv', 'gyro')).toEqual({
      time: null,
      x: null,
      y: null,
      z: null,
    });
  });
});

describe('extractChannel', () => {
  it('converte m/s2 in g e mantiene il tempo in secondi', () => {
    const table = parseCsv(PHYPHOX);
    const mapping = guessMapping(table.headers, 'phyphox.csv', 'accel');
    const channel = extractChannel(table, mapping, 'accel', { accelUnit: 'mps2' });
    expect(channel).not.toBeNull();
    expect(channel?.t[1]).toBeCloseTo(0.01, 6);
    expect(channel?.v[1][1]).toBeCloseTo(1, 3);
    expect(channel?.dtMedianS).toBeCloseTo(0.01, 6);
  });

  it('suggerisce l unita dal modulo mediano', () => {
    expect(suggestAccelUnit(9.81)).toBe('mps2');
    expect(suggestAccelUnit(1)).toBe('g');
    expect(suggestAccelUnit(30)).toBeNull();
  });
});

describe('mergeChannels', () => {
  const accelRows = ['time,ax,ay,az'];
  for (let i = 0; i < 100; i += 1) {
    accelRows.push(`${i / 100},0,0,1`);
  }
  const gyroRows = ['time,gx,gy,gz'];
  for (let i = 0; i < 100; i += 1) {
    gyroRows.push(`${i / 100},0,0,0.5`);
  }

  it('accoppia direttamente timestamp identici', () => {
    const accel = extractChannel(parseCsv(accelRows.join('\n')), guessMapping(parseCsv(accelRows.join('\n')).headers, 'a.csv', 'accel'), 'accel');
    const gyroTable = parseCsv(gyroRows.join('\n'));
    const gyro = extractChannel(gyroTable, guessMapping(gyroTable.headers, 'g.csv', 'gyro'), 'gyro');
    const merged = mergeChannels(accel!, gyro!);
    expect(merged.directPairing).toBe(true);
    expect(merged.samples).toHaveLength(100);
    expect(merged.samples[10].t).toBeCloseTo(0.1, 6);
    expect(merged.samples[10].g[2]).toBeCloseTo(0.5, 6);
  });

  it('interpola il giro quando i due file hanno rate diversi', () => {
    const slowGyro: string[] = ['time,gx,gy,gz'];
    for (let i = 0; i < 10; i += 1) {
      slowGyro.push(`${i / 10},0,0,${i}`);
    }
    const accelTable = parseCsv(accelRows.join('\n'));
    const gyroTable = parseCsv(slowGyro.join('\n'));
    const merged = mergeChannels(
      extractChannel(accelTable, guessMapping(accelTable.headers, 'a.csv', 'accel'), 'accel')!,
      extractChannel(gyroTable, guessMapping(gyroTable.headers, 'g.csv', 'gyro'), 'gyro')!
    );
    expect(merged.directPairing).toBe(false);
    expect(merged.samples.length).toBeGreaterThan(90);
    // A meta' strada tra 4 e 5 rad/s.
    const at = merged.samples.find((sample) => Math.abs(sample.t - 0.45) < 0.005);
    expect(at?.g[2]).toBeCloseTo(4.5, 1);
  });
});

describe('parseCurveExport', () => {
  const valid = {
    schemaVersion: 1,
    exportedAt: '2026-12-14T10:00:00.000Z',
    id: '2026-12-14-T11-01-55-cf64',
    appVersion: '0.1.0',
    source: 'live',
    device: { model: 'iPhone 15 Pro', osVersion: '27.0', role: 'single' },
    startedAt: '2026-12-14T11:01:55.337Z',
    endedAt: '2026-12-14T11:06:55.865Z',
    sampleRateHz: 100,
    gps: true,
    calibration: null,
    thresholds: {},
    quality: 'high',
    dataQuality: { gapPct: 0, malformedLines: 0, truncated: false, sampleCount: 30011 },
    summary: {
      durationS: 300.48,
      rateHz: 99.87,
      gapCount: 0,
      gapDurationS: 0,
      turns: 1,
      leftTurns: 1,
      rightTurns: 0,
      carvingPercent: 100,
      slipMeanDeg: 3.2,
      edgeAngleMaxDeg: 42.1,
      radiusMeanM: 18.4,
      loadPeakG: 1.8,
      vibrationMeanG2: 0.002,
    },
    turns: [
      {
        index: 1,
        side: 'left',
        tStart: 1.5,
        tEnd: 4.5,
        apexT: 3,
        durationS: 3,
        turnAngleDeg: 90,
        edgeAngleMeanDeg: 35,
        edgeAngleMaxDeg: 42.1,
        edgeChangeDegS: 20,
        slipApexDeg: 3.2,
        radiusM: 18.4,
        loadApexG: 1.8,
        vibrationG2: 0.002,
        carving: true,
      },
    ],
  };

  it('accetta un export valido e conserva le curve', () => {
    const result = parseCurveExport(JSON.stringify(valid));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.turns).toHaveLength(1);
      expect(result.data.summary.turns).toBe(1);
      expect(result.data.dataQuality.sampleCount).toBe(30011);
    }
  });

  it('rifiuta JSON non valido o schema sconosciuto', () => {
    expect(parseCurveExport('{').ok).toBe(false);
    expect(parseCurveExport(JSON.stringify({ ...valid, schemaVersion: 2 })).ok).toBe(false);
    expect(parseCurveExport(JSON.stringify({ ...valid, turns: 'nope' })).ok).toBe(false);
  });

  it('scarta curve malformate senza far fallire il file', () => {
    const result = parseCurveExport(
      JSON.stringify({ ...valid, turns: [{ side: 'su' }, valid.turns[0]] })
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.turns).toHaveLength(1);
    }
  });
});
