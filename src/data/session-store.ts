/**
 * Storage locale delle sessioni.
 *
 * Layout su disco (document directory dell'app):
 *
 *   sessions/
 *     2026-12-14T18-32-05-4f2a/
 *       meta.json      # metadati + riepilogo (schema versionato)
 *       raw.ndjson     # campioni IMU, una riga JSON per campione
 *       gps.ndjson     # campioni GPS (una riga per fix), opzionale
 *       index.json     # (non usato: l'elenco si ricava dalla cartella)
 *
 * Scrivi NDJSON in append ogni pochi secondi: se l'app viene chiusa a forza
 * i campioni gia' scritti restano e la sessione si puo' recuperare.
 */

import { Directory, File, Paths } from 'expo-file-system';

import type { RecordedSample } from '@/sensors/recorder';

import { mergedSessionTitle } from './session-display';
import {
  SCHEMA_VERSION,
  type CreateSessionInput,
  type SessionMeta,
  type SessionStatus,
  type SessionSummary,
  type SessionTurn,
} from './session-types';

const ROOT_DIR_NAME = 'sessions';
const META_FILE = 'meta.json';
const RAW_FILE = 'raw.ndjson';
const GPS_FILE = 'gps.ndjson';
const FLUSH_INTERVAL_MS = 5000;

let activeSessionId: string | null = null;

function root(): Directory {
  return new Directory(Paths.document, ROOT_DIR_NAME);
}

function ensureRoot(): Directory {
  const dir = root();
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function sessionDir(id: string): Directory {
  return new Directory(ensureRoot(), id);
}

function metaFile(id: string): File {
  return new File(sessionDir(id), META_FILE);
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

function randomSuffix(): string {
  return Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, '0');
}

function newSessionId(now: Date): string {
  return [
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    `T${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`,
    randomSuffix(),
  ].join('-');
}

function writeMeta(meta: SessionMeta): void {
  const file = metaFile(meta.id);
  if (!file.exists) {
    file.create({ intermediates: true });
  }
  file.writeSync(JSON.stringify(meta, null, 2));
}

export function getActiveSessionId(): string | null {
  return activeSessionId;
}

export function setActiveSessionId(id: string | null): void {
  activeSessionId = id;
}

export interface SessionWriter {
  readonly id: string;
  /** Aggiunge campioni al buffer; scrive su disco se e' passato abbastanza tempo. */
  addSamples(samples: RecordedSample[]): void;
  /** Forza la scrittura su disco di tutto il buffer. */
  flush(): void;
}

function formatSample(sample: RecordedSample): string {
  const [ax, ay, az] = sample.a;
  const [gx, gy, gz] = sample.g;
  return (
    `{"t":${sample.t.toFixed(4)},` +
    `"a":[${ax.toFixed(5)},${ay.toFixed(5)},${az.toFixed(5)}],` +
    `"g":[${gx.toFixed(5)},${gy.toFixed(5)},${gz.toFixed(5)}]}\n`
  );
}

/**
 * Crea una sessione nuova e restituisce il writer per i campioni grezzi.
 * Scrive subito `meta.json` con status "recording" (crash recovery).
 */
export function createSession(input: CreateSessionInput): { meta: SessionMeta; writer: SessionWriter } {
  const now = new Date();
  const id = newSessionId(now);
  const startedAt = input.startedAt ?? now.toISOString();

  ensureRoot().createDirectory(id);

  const meta: SessionMeta = {
    schemaVersion: SCHEMA_VERSION,
    id,
    title: input.title ?? null,
    kind: input.kind ?? 'single',
    appVersion: input.appVersion,
    source: input.source ?? 'live',
    device: input.device,
    startedAt,
    endedAt: null,
    status: 'recording',
    targetRateHz: input.targetRateHz,
    gps: input.gps,
    calibration: null,
    syncMarkers: [],
    merge: input.merge ?? null,
    summary: null,
    turns: [],
  };
  writeMeta(meta);

  const rawFile = new File(sessionDir(id), RAW_FILE);
  if (!rawFile.exists) {
    rawFile.create({ intermediates: true });
  }

  let buffer: string[] = [];
  let bufferedLines = 0;
  let lastFlushAt = Date.now();

  const flush = () => {
    if (buffer.length === 0) {
      return;
    }
    const text = buffer.join('');
    buffer = [];
    bufferedLines = 0;
    lastFlushAt = Date.now();
    try {
      rawFile.writeSync(text, { append: true });
    } catch (error) {
      console.warn('curve: scrittura campioni fallita', error);
    }
  };

  const writer: SessionWriter = {
    id,
    addSamples(samples) {
      if (samples.length === 0) {
        return;
      }
      for (const sample of samples) {
        buffer.push(formatSample(sample));
      }
      bufferedLines += samples.length;
      if (bufferedLines >= 500 || Date.now() - lastFlushAt >= FLUSH_INTERVAL_MS) {
        flush();
      }
    },
    flush,
  };

  activeSessionId = id;
  return { meta, writer };
}

/** Aggiunge una riga GPS gia' serializzata (chiamata anche dal task in background). */
export function appendGpsLine(sessionId: string, line: string): void {
  const file = new File(sessionDir(sessionId), GPS_FILE);
  try {
    if (!file.exists) {
      file.create({ intermediates: true });
    }
    file.writeSync(line.endsWith('\n') ? line : `${line}\n`, { append: true });
  } catch (error) {
    console.warn('curve: scrittura GPS fallita', error);
  }
}

/** Chiude la sessione: aggiorna stato, fine e riepilogo. */
export function finalizeSession(
  id: string,
  summary: SessionSummary,
  status: SessionStatus = 'complete',
  endedAt?: string | null,
  pauses?: { startS: number; endS: number }[]
): SessionMeta | null {
  const meta = getSession(id);
  if (!meta) {
    return null;
  }
  const updated: SessionMeta = {
    ...meta,
    status,
    endedAt: endedAt ?? new Date().toISOString(),
    summary,
    ...(pauses && pauses.length > 0 ? { pauses } : {}),
  };
  writeMeta(updated);
  if (activeSessionId === id) {
    activeSessionId = null;
  }
  return updated;
}

/**
 * Salva l'esito dell'unione a due gambe nella sessione: da questo momento la
 * sessione E' l'unione (kind/title aggiornati), e in home resta solo lei —
 * la copia della singola gamba viene rimossa dal chiamante (deleteSession).
 */
export function updateSessionMerge(
  id: string,
  merge: SessionMeta['merge'],
  hostRole?: 'left' | 'right'
): SessionMeta | null {
  const meta = getSession(id);
  if (!meta) {
    return null;
  }
  const updated: SessionMeta = merge
    ? {
        ...meta,
        merge,
        kind: 'merged',
        title: meta.title ?? mergedSessionTitle(meta.startedAt),
        // La gamba registrata su questo telefono diventa nota anche se in
        // registrazione il ruolo era rimasto "single": serve a etichettare
        // le curve della sessione unita.
        device: hostRole ? { ...meta.device, role: hostRole } : meta.device,
      }
    : { ...meta, merge: null, kind: 'single', title: null };
  writeMeta(updated);
  return updated;
}

/**
 * Rinomina la sessione. Titolo vuoto = nessuno (torna il titolo automatico:
 * "Unione gambe Sx + Dx · data" per le unioni, ruolo+data per le singole).
 */
export function updateSessionTitle(id: string, title: string | null): SessionMeta | null {
  const meta = getSession(id);
  if (!meta) {
    return null;
  }
  const trimmed = title?.trim() ?? '';
  const updated: SessionMeta = { ...meta, title: trimmed.length > 0 ? trimmed : null };
  writeMeta(updated);
  return updated;
}

/** Salva le curve serializzate (import JSON). */
export function updateSessionTurns(id: string, turns: SessionTurn[]): SessionMeta | null {
  const meta = getSession(id);
  if (!meta) {
    return null;
  }
  const updated: SessionMeta = { ...meta, turns };
  writeMeta(updated);
  return updated;
}

export function getSession(id: string): SessionMeta | null {
  const file = metaFile(id);
  try {
    if (!file.exists) {
      return null;
    }
    const parsed = JSON.parse(file.textSync()) as SessionMeta;
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || typeof parsed.id !== 'string') {
      return null;
    }
    return parsed;
  } catch (error) {
    console.warn(`curve: meta illeggibile per ${id}`, error);
    return null;
  }
}

/** Elenca le sessioni, dalla piu' recente. */
export function listSessions(): SessionMeta[] {
  const dir = root();
  if (!dir.exists) {
    return [];
  }

  const metas: SessionMeta[] = [];
  for (const entry of dir.list()) {
    if (!(entry instanceof Directory)) {
      continue;
    }
    const meta = getSession(entry.name);
    if (meta) {
      metas.push(meta);
    }
  }

  return metas.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

/**
 * Marca come "interrupted" le sessioni rimaste in stato recording dopo un crash
 * o una chiusura forzata. Chiamala all'avvio della home.
 */
export function recoverInterruptedSessions(): number {
  if (activeSessionId !== null) {
    return 0;
  }

  let recovered = 0;
  for (const meta of listSessions()) {
    if (meta.status !== 'recording') {
      continue;
    }
    const updated: SessionMeta = { ...meta, status: 'interrupted', endedAt: meta.endedAt };
    try {
      writeMeta(updated);
      recovered += 1;
    } catch (error) {
      console.warn(`curve: recupero fallito per ${meta.id}`, error);
    }
  }
  return recovered;
}

export function deleteSession(id: string): boolean {
  const dir = sessionDir(id);
  try {
    if (dir.exists) {
      dir.delete();
    }
    if (activeSessionId === id) {
      activeSessionId = null;
    }
    return true;
  } catch (error) {
    console.warn(`curve: cancellazione fallita per ${id}`, error);
    return false;
  }
}

/** Percorso del file grezzo (per import/export e debug). */
export function rawFileUri(id: string): string {
  return new File(sessionDir(id), RAW_FILE).uri;
}

/** Percorso del file GPS (per import/export e debug). */
export function gpsFileUri(id: string): string {
  return new File(sessionDir(id), GPS_FILE).uri;
}
