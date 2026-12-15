/**
 * Titoli e identificazione delle sessioni nella UI e nello storage.
 *
 * Prima dell'unione a due gambe ogni riga in home mostrava solo la data:
 * impossibile distinguere la gamba Sx, la Dx e la sessione unita. Ora:
 * - unione:  "Unione gambe Sx + Dx · 14/12 16:21"
 * - singola: "Gamba sinistra · 14/12 16:21" (o destra / nessuna etichetta)
 */

import { formatDateTime } from './format';
import type { SessionMeta } from './session-types';

/** Vero se la sessione e' (o contiene gia') l'unione di due gambe. */
export function isMergedSession(meta: SessionMeta): boolean {
  return meta.kind === 'merged' || meta.merge != null;
}

/** Titolo canonico di una sessione unita, dal suo inizio. */
export function mergedSessionTitle(startedAtIso: string): string {
  return `Unione gambe Sx + Dx · ${formatDateTime(startedAtIso)}`;
}

const ROLE_TITLES: Record<SessionMeta['device']['role'], string> = {
  left: 'Gamba sinistra',
  right: 'Gamba destra',
  single: 'Sessione',
};

/** Titolo principale mostrato in home e in testa alla schermata sessione. */
export function sessionDisplayTitle(meta: SessionMeta): string {
  // Un nome scelto dall'utente vale sempre, singola o unione che sia.
  if (meta.title) {
    return meta.title;
  }
  if (isMergedSession(meta)) {
    return mergedSessionTitle(meta.startedAt);
  }
  return `${ROLE_TITLES[meta.device.role]} · ${formatDateTime(meta.startedAt)}`;
}

/**
 * Nome file per gli export dal titolo della sessione:
 * "Gamba destra · 15/12 20:50" -> "Gamba-destra-15-12-20-50".
 */
export function sanitizeFileBaseName(title: string): string {
  const cleaned = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned : 'sessione';
}

/** Base del nome file export (JSON/CSV) dal titolo visualizzato. */
export function exportFileBaseName(meta: SessionMeta): string {
  return sanitizeFileBaseName(sessionDisplayTitle(meta));
}

/**
 * Riga-secondaria sintetica per la home: per l'unione dice subito quante
 * curve sono abbinate e se il confronto e' parziale.
 */
export function mergedHomeSubtitle(meta: SessionMeta): string | null {
  const merge = meta.merge;
  if (!merge) {
    return null;
  }
  const parts = [`${merge.matchedTurns} curve abbinate`];
  const unmatched = (merge.unmatchedLeftCount ?? 0) + (merge.unmatchedRightCount ?? 0);
  if (unmatched > 0) {
    parts.push(`${unmatched} non abbinate`);
  }
  parts.push(merge.quality === 'high' ? 'qualità buona' : 'qualità bassa');
  return parts.join(' · ');
}
