/**
 * Salvataggio di una sessione importata (CSV o JSON) nello stesso storage
 * delle sessioni live, cosi' analisi, export ed eliminazione funzionano uguale.
 */

import { StreamStats } from '@/sensors/stream-stats';
import type { RecordedSample } from '@/sensors/recorder';

import { createSession, finalizeSession, updateSessionTurns } from '../session-store';
import type {
  SessionDevice,
  SessionKind,
  SessionMergeSummary,
  SessionMeta,
  SessionSource,
  SessionSummary,
  SessionTurn,
} from '../session-types';

export interface SaveImportedSessionInput {
  appVersion: string;
  source: SessionSource;
  device: SessionDevice;
  startedAt: string;
  targetRateHz: number;
  gps: boolean;
  /** Campioni grezzi: assenti per un import JSON (solo riepilogo). */
  samples?: RecordedSample[];
  /** Riepilogo gia' calcolato (import JSON). */
  summary?: SessionSummary;
  turns?: SessionTurn[];
  /** Impostato per l'import JSON: fine nota. */
  endedAt?: string | null;
  /** Identita' conservata per l'import di una sessione gia' unita. */
  title?: string | null;
  kind?: SessionKind;
  merge?: SessionMergeSummary | null;
}

/** Statistiche di qualita' dai soli timestamp (stessa metrica della live). */
export function summaryFromSamples(
  samples: readonly RecordedSample[],
  targetRateHz: number
): SessionSummary {
  const stats = new StreamStats({ targetHz: targetRateHz });
  for (const sample of samples) {
    stats.push(sample.t);
  }
  const snapshot = stats.snapshot();
  return {
    samples: snapshot.samples,
    durationS: snapshot.elapsedS,
    rateHz: snapshot.meanRateHz,
    gapCount: snapshot.gapCount,
    gapDurationS: snapshot.gapDurationS,
    gapPct: snapshot.gapPct,
    maxGapS: snapshot.maxGapS,
  };
}

export interface SaveImportedSessionResult {
  meta: SessionMeta;
  /** Campioni scritti su disco. */
  writtenSamples: number;
}

export function saveImportedSession(
  input: SaveImportedSessionInput
): SaveImportedSessionResult | null {
  const { meta, writer } = createSession({
    appVersion: input.appVersion,
    device: input.device,
    targetRateHz: input.targetRateHz,
    gps: input.gps,
    source: input.source,
    startedAt: input.startedAt,
    title: input.title ?? null,
    kind: input.kind,
    merge: input.merge ?? null,
  });

  const samples = input.samples ?? [];
  if (samples.length > 0) {
    writer.addSamples(samples);
    writer.flush();
  }

  const summary = input.summary ?? summaryFromSamples(samples, input.targetRateHz);
  const finalized = finalizeSession(meta.id, summary, 'complete', input.endedAt ?? null);
  if (!finalized) {
    return null;
  }

  if (input.turns && input.turns.length > 0) {
    updateSessionTurns(meta.id, input.turns);
  }

  return { meta: finalized, writtenSamples: samples.length };
}
