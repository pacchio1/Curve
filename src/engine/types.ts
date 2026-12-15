/**
 * Tipi condivisi del motore metriche.
 *
 * Tutto qui dentro deve restare puro TypeScript: niente import da react-native,
 * expo o dal DOM. Cosi' il motore gira nei test in Node e in un worker senza UI.
 */

/** Vettore 3D immutabile. */
export type Vec3 = readonly [number, number, number];

/** Quaternione (w, x, y, z), convenzione Hamilton, ruota vettori body -> world. */
export type Quat = readonly [number, number, number, number];

/** Un campione IMU in frame dispositivo. */
export interface ImuSample {
  /** Timestamp in secondi (monotono). */
  t: number;
  /** Accelerazione in g (include la gravita'). */
  accel: Vec3;
  /** Velocita' angolare in rad/s. */
  gyro: Vec3;
}

/** Campione GPS opzionale, allineato temporalmente ai campioni IMU. */
export interface GpsSample {
  t: number;
  /** Velocita' in m/s. */
  speed?: number;
  /** Direzione di moto in gradi (0 = nord, senso orario). */
  headingDeg?: number;
  /** Quota in m (dal barometro o GPS). */
  altitude?: number;
}

/** Lato di una curva, dal punto di vista dello sciatore. */
export type TurnSide = 'left' | 'right';

/** Curva segmentata da yaw rate. */
export interface Turn {
  /** Indice del primo campione della curva. */
  startIndex: number;
  /** Indice dell'ultimo campione (incluso). */
  endIndex: number;
  /** Indice del campione con |yaw rate| massimo. */
  apexIndex: number;
  side: TurnSide;
  /** Durata in secondi. */
  durationS: number;
  /** Angolo totale di rotazione (integrale del yaw rate), in gradi, sempre positivo. */
  turnAngleDeg: number;
}

/** Metriche aggregate di una curva. Valori NaN quando il dato non e' disponibile. */
export interface TurnMetrics {
  side: TurnSide;
  durationS: number;
  turnAngleDeg: number;
  /** Angolo di inclinazione medio durante la curva, in gradi (proxy femore, non sci). */
  edgeAngleMeanDeg: number;
  /** Massima inclinazione, in gradi. */
  edgeAngleMaxDeg: number;
  /** Velocita' di cambio bordo, in gradi/s. */
  edgeChangeDegS: number;
  /** Slip all'apice, in gradi: media dei moduli nella finestra ±0.25 s (0 = carve puro). */
  slipApexDeg: number;
  /** Raggio stimato all'apice, in metri (NaN senza GPS). */
  radiusM: number;
  /** Carico lungo la gamba all'apice, in g (forza specifica completa). */
  loadApexG: number;
  /** Carico massimo (modulo) sull'intera curva, in g. */
  loadMaxG: number;
  /** Potenza della banda 20-45 Hz durante la curva, in g^2. */
  vibrationG2: number;
  /** Classificazione carve/skid in base alle soglie. */
  carving: boolean;
}

/** Riepilogo di una sessione. */
export interface SessionMetrics {
  durationS: number;
  /** Rate effettivo in Hz. */
  rateHz: number;
  /** Numero di buchi nel segnale. */
  gapCount: number;
  /** Durata totale dei buchi, in secondi. */
  gapDurationS: number;
  turnCount: number;
  leftTurns: number;
  rightTurns: number;
  /** Percentuale di curve classificate carve. */
  carvingPercent: number;
  /** Slip medio all'apice, in gradi. */
  slipMeanDeg: number;
  /** Inclinazione massima, in gradi. */
  edgeAngleMaxDeg: number;
  /** Raggio medio, in metri (NaN senza GPS). */
  radiusMeanM: number;
  /** Velocita' media GPS, in m/s (NaN senza GPS o senza fix con velocita'). */
  speedMeanMps: number;
  /** Picco di carico, in g. */
  loadPeakG: number;
  /** Vibrazione media per curva, in g^2. */
  vibrationMeanG2: number;
  turns: TurnMetrics[];
}

/** Soglie configurabili: i default NON sono validati su neve. */
export interface Thresholds {
  /** Slip sotto cui la curva e' considerata carve, in gradi. */
  slipMaxDeg: number;
  /** Vibrazione sopra cui la curva e' considerata "dura", in g^2. */
  vibrationMaxG2: number;
  /** Durata minima di una curva, in secondi. */
  minTurnDurationS: number;
  /** Yaw rate per entrare nella curva, in rad/s. */
  yawEnterRadS: number;
  /** Yaw rate per uscire dalla curva, in rad/s. */
  yawExitRadS: number;
  /** Angolo minimo di rotazione per accettare una curva, in gradi. */
  minTurnAngleDeg: number;
  /** Pausa massima tra due archi della stessa curva, in secondi. */
  mergeGapS: number;
  /** Velocita' minima per calcolare il raggio, in m/s. */
  minSpeedMps: number;
}
