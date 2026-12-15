/**
 * Intervalli consigliati per le metriche mostrate all'utente.
 *
 * Valori indicativi da letteratura divulgativa e pratica comune (Carv,
 * Neuwirth/Salzburg Research, Snyder): NON sono soglie misurate su questo
 * dispositivo. Servono per colorare le barre nella UI: banda verde =
 * intervallo consigliato.
 *
 * Femore: il telefono sta in tasca sulla coscia (configurazione standard),
 * non sullo sci: edge angle e carico vanno letti come stime relative.
 */

export interface MetricRange {
  /** Etichetta in italiano. */
  label: string;
  unit: string;
  /** Estremi della barra (scala). */
  domain: [number, number];
  /** Intervallo consigliato: la banda verde. */
  good: [number, number];
  /** Cifre decimali da mostrare. */
  digits: number;
  /** Nota breve mostrata sotto la barra. */
  note?: string;
  /** Spiegazione semplice ("terra terra"), mostrata su richiesta. */
  hint?: string;
}

export const METRIC_RANGES = {
  speedKmh: {
    label: 'Velocità media in movimento',
    unit: 'km/h',
    domain: [0, 80],
    good: [20, 40],
    digits: 0,
    note: '20–40 ricreativo, 40–60 buon livello (fermi esclusi)',
    hint:
      "Quanto vai veloce mentre ti muovi: i momenti fermo (partenze, code) non abbassano la media. Andare forte non vuol dire sciare bene: guarda se il raggio resta costante.",
  },
  radiusM: {
    label: 'Raggio medio',
    unit: 'm',
    domain: [0, 45],
    good: [8, 25],
    digits: 1,
    note: '8–12 corto, 15–25 medio, 25–45 GS',
    hint:
      "Quanto è larga la curva. Numero piccolo = curva stretta, numero grande = curva ampia.",
  },
  turnDurationS: {
    label: 'Durata media curva',
    unit: 's',
    domain: [0, 5],
    good: [1.2, 3.5],
    digits: 1,
    note: '1.2–2 corto, 2–3.5 medio, 3.5–5 lungo',
    hint:
      "Quanto dura una curva, da un cambio di direzione al successivo.",
  },
  loadG: {
    label: 'Carico picco',
    unit: 'g',
    domain: [0, 4],
    good: [1.1, 2.5],
    digits: 2,
    note: '1.1–1.5 ricreativo, 2.5–3.5 GS · stima sul telefono',
    hint:
      "Quanta forza arriva sulla gamba dentro la curva, stimata da come il telefono e' orientato in tasca. Più alto = stai spingendo di più, ma senza calibrazione prendila come confronto tra curve, non come misura assoluta.",
  },
  slipDeg: {
    label: 'Slip medio',
    unit: '°',
    domain: [0, 30],
    good: [0, 5],
    digits: 1,
    note: 'sotto 5° curva pulita, 10–30 gli sci scivolano',
    hint:
      "Quanto gli sci scivolano di lato invece di tagliare la neve con lo spigolo (quello che si chiama “derapata”). Vicino a 0 = curva pulita; alto = lo sci scappa di lato.",
  },
  edgeDeg: {
    label: 'Edge max',
    unit: '°',
    domain: [0, 90],
    good: [30, 60],
    digits: 0,
    note: 'apparente sul femore: ~10–25° in meno dello sci',
    hint:
      "Quanto inclini lo sci, stimato dalla coscia. Serve a capire se tieni l'edge in curva.",
  },
  carvingPct: {
    label: 'Carving',
    unit: '%',
    domain: [0, 100],
    good: [60, 100],
    digits: 0,
    note: 'quota di curve tagliate con lo spigolo',
    hint:
      "Percentuale di curve in cui hai tagliato la neve con lo spigolo invece di scivolare di lato. 100% = tutte pulite.",
  },
  rateHz: {
    label: 'Rate',
    unit: 'Hz',
    domain: [0, 120],
    good: [90, 110],
    digits: 1,
    note: 'sotto 80 Hz le metriche sono meno affidabili',
    hint:
      "Quanti dati al secondo arrivano dai sensori. Più basso = misure meno precise.",
  },
  gapPct: {
    label: 'Buchi',
    unit: '%',
    domain: [0, 100],
    good: [0, 5],
    digits: 1,
    note: 'tempo senza campioni: sopra 5% qualità bassa',
    hint:
      "Tempo in cui non è arrivato nessun dato (app fermata dal telefono o sensori spenti).",
  },
} satisfies Record<string, MetricRange>;

export type MetricKey = keyof typeof METRIC_RANGES;

/** Frazione 0..1 di `value` nella scala, per la posizione nella barra. */
export function fractionIn(value: number, domain: [number, number]): number {
  if (!Number.isFinite(value) || domain[1] <= domain[0]) {
    return 0;
  }
  const fraction = (value - domain[0]) / (domain[1] - domain[0]);
  return Math.min(1, Math.max(0, fraction));
}

/** Vero se il valore cade nella banda verde. */
export function inRecommended(value: number, range: MetricRange): boolean {
  return (
    Number.isFinite(value) && value >= range.good[0] && value <= range.good[1]
  );
}
