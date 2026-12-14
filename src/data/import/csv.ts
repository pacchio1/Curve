/**
 * Parser CSV per l'import di dati esterni (Sensor Logger, phyphox, export generici).
 *
 * Puro TypeScript: nessun import Expo/RN, cosi' si testa in Node. Tollerante:
 * righe con numero di colonne diverso vengono scartate, non fanno crash.
 */

export type CsvDelimiter = ',' | ';' | '\t';

export interface CsvTable {
  /** Nomi delle colonne, se la prima riga e' un'intestazione. */
  headers: string[] | null;
  /** Righe di dati (senza intestazione). */
  rows: string[][];
  delimiter: CsvDelimiter;
  /** Numero di colonne (dal massimo osservato). */
  columnCount: number;
  /** Righe scartate perche' con un numero di colonne diverso. */
  malformedRows: number;
  /** Vero se il file supera il limite e la coda e' stata ignorata. */
  truncated: boolean;
}

export const MAX_CSV_ROWS = 500_000;

export type ChannelKind = 'accel' | 'gyro';

export interface CsvMapping {
  time: number | null;
  x: number | null;
  y: number | null;
  z: number | null;
}

function detectDelimiter(firstLine: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && (char === ',' || char === ';' || char === '\t')) {
      counts[char] += 1;
    }
  }
  const best = (Object.keys(counts) as CsvDelimiter[]).reduce(
    (winner, key) => (counts[key] > counts[winner] ? key : winner),
    ',' as CsvDelimiter
  );
  return counts[best] > 0 ? best : ',';
}

/** Divide una riga CSV rispettando le virgolette ("a,b" e "" come escape). */
export function splitCsvLine(line: string, delimiter: CsvDelimiter): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"' && current.trim().length === 0) {
      quoted = true;
      current = '';
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isNumericCell(cell: string, delimiter: CsvDelimiter): boolean {
  if (cell.length === 0) {
    return false;
  }
  // Con il punto e virgola la virgola decimale e' comune ("12,5").
  const normalized = delimiter === ';' ? cell.replace(',', '.') : cell;
  return Number.isFinite(Number(normalized));
}

export function parseCsv(text: string, maxRows = MAX_CSV_ROWS): CsvTable {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/);
  const firstLine = lines.find((line) => line.trim().length > 0) ?? '';
  const delimiter = detectDelimiter(firstLine);

  let headers: string[] | null = null;
  const rows: string[][] = [];
  let malformedRows = 0;
  let truncated = false;
  let columnCount = 0;

  for (const rawLine of lines) {
    if (rawLine.trim().length === 0) {
      continue;
    }
    const cells = splitCsvLine(rawLine, delimiter);
    if (headers === null && rows.length === 0) {
      const nonEmpty = cells.filter((cell) => cell.length > 0);
      const numeric = nonEmpty.filter((cell) => isNumericCell(cell, delimiter)).length;
      if (nonEmpty.length > 0 && numeric < nonEmpty.length) {
        headers = cells;
        columnCount = cells.length;
        continue;
      }
    }
    if (rows.length >= maxRows) {
      truncated = true;
      break;
    }
    if (columnCount === 0) {
      columnCount = cells.length;
    }
    if (cells.length !== columnCount) {
      malformedRows += 1;
      continue;
    }
    rows.push(cells);
  }

  return { headers, rows, delimiter, columnCount, malformedRows, truncated };
}

/** Nome leggibile di una colonna (per la UI). */
export function columnLabel(table: CsvTable, index: number): string {
  if (table.headers && table.headers[index]) {
    return table.headers[index];
  }
  return `Colonna ${index + 1}`;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const TIME_NAMES = [
  'time',
  'timestamp',
  'times',
  't',
  'seconds',
  'secondselapsed',
  'elapsed',
  'elapsedtime',
  'tempo',
];

const AXIS_STEMS: Record<ChannelKind, readonly string[]> = {
  accel: ['accelerometer', 'linearacceleration', 'acceleration', 'accel', 'acc'],
  gyro: ['gyroscopeuncalibrated', 'gyroscope', 'gyro'],
};

const UNIT_SUFFIXES = ['rads', 'degs', 'mps2', 'ms2', 'rad', 'deg', 'ms', 'hz', 'g', 's'];

/** Toglie l'unita' finale ("Gyroscope x (rad/s)" -> "gyroscopex"). */
function stripUnitSuffix(normalized: string): string {
  let value = normalized;
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of UNIT_SUFFIXES) {
      if (value.length > suffix.length && value.endsWith(suffix)) {
        value = value.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return value;
}

function axisScore(normalized: string, kind: ChannelKind, axis: 'x' | 'y' | 'z'): number {
  if (normalized.length === 0) {
    return 0;
  }
  const short = `${kind === 'accel' ? 'a' : 'g'}${axis}`;
  const stripped = stripUnitSuffix(normalized);
  if (normalized === short || stripped === short) {
    return 100;
  }
  if (!stripped.endsWith(axis)) {
    return 0;
  }
  const stem = stripped.slice(0, -1);
  if (AXIS_STEMS[kind].includes(stem)) {
    return 90;
  }
  if (AXIS_STEMS[kind].some((candidate) => stem.includes(candidate))) {
    return 70;
  }
  return 0;
}

function pickColumn(
  headers: string[],
  score: (normalized: string, index: number) => number,
  taken: Set<number>
): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (let i = 0; i < headers.length; i += 1) {
    if (taken.has(i)) {
      continue;
    }
    const value = score(normalizeHeader(headers[i]), i);
    if (value > bestScore) {
      best = i;
      bestScore = value;
    }
  }
  return bestScore >= 60 ? best : null;
}

/**
 * Prova a dedurre le colonne dall'intestazione e dal nome del file.
 * Sensor Logger esporta un file per sensore con colonne `x,y,z`: in quel caso
 * il nome del file ("Accelerometer", "Gyroscope") decide il canale.
 */
export function guessMapping(
  headers: string[] | null,
  fileName: string,
  kind: ChannelKind
): CsvMapping {
  if (!headers) {
    return { time: null, x: null, y: null, z: null };
  }
  const taken = new Set<number>();
  const time = pickColumn(headers, (normalized) => (TIME_NAMES.includes(normalized) ? 100 : 0), taken);
  if (time !== null) {
    taken.add(time);
  }

  const mapping: CsvMapping = {
    time,
    x: pickColumn(headers, (normalized) => axisScore(normalized, kind, 'x'), taken),
    y: pickColumn(headers, (normalized) => axisScore(normalized, kind, 'y'), taken),
    z: pickColumn(headers, (normalized) => axisScore(normalized, kind, 'z'), taken),
  };

  // Colonne generiche x/y/z: solo se il nome del file chiarisce il sensore.
  const lowerName = fileName.toLowerCase();
  const fileHint =
    kind === 'accel' ? /accel|accelerometer|linear/.test(lowerName) : /gyro/.test(lowerName);

  if (fileHint && (mapping.x === null || mapping.y === null || mapping.z === null)) {
    const generic = (suffix: 'x' | 'y' | 'z') =>
      headers.findIndex((header, index) => {
        if (taken.has(index)) {
          return false;
        }
        const normalized = normalizeHeader(header);
        return normalized === suffix || normalized.endsWith(`_${suffix}`) || normalized === `col${suffix}`;
      });
    const x = mapping.x ?? generic('x');
    const y = mapping.y ?? generic('y');
    const z = mapping.z ?? generic('z');
    if (x !== null && y !== null && z !== null) {
      return { time, x, y, z };
    }
    // Layout tipico Sensor Logger: time, seconds_elapsed, z, y, x (ordine inverso).
    const candidates = headers.map((_, index) => index).filter((index) => index !== time);
    if (headers.length >= 4 && candidates.length >= 3) {
      const lastThree = candidates.slice(-3);
      return { time, x: lastThree[2], y: lastThree[1], z: lastThree[0] };
    }
  }

  return mapping;
}

/** Unita' dichiarata nell'intestazione, se presente. */
export function unitHint(headers: string[] | null): {
  accel: 'g' | 'mps2' | null;
  gyro: 'rad' | 'deg' | null;
} {
  if (!headers) {
    return { accel: null, gyro: null };
  }
  const normalized = headers.map(normalizeHeader);
  const accelHeaders = normalized.filter((header) => /accel|linearacceleration/.test(header));
  const gyroHeaders = normalized.filter((header) => /gyro/.test(header));
  const accel: 'g' | 'mps2' | null = accelHeaders.some((header) => /ms2|mps2|ms$/.test(header))
    ? 'mps2'
    : null;
  const gyro: 'rad' | 'deg' | null = gyroHeaders.some((header) => /deg/.test(header))
    ? 'deg'
    : gyroHeaders.some((header) => /rad/.test(header))
      ? 'rad'
      : null;
  return { accel, gyro };
}
