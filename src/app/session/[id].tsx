import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MetricBar } from '@/components/metric-bar';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { METRIC_RANGES } from '@/engine/ranges';
import { tipsForMetrics, type Tip } from '@/engine/tips';
import { analyzeStoredSession, type StoredAnalysis } from '@/data/analyze-session';
import { shareRawSession, shareSessionJson, shareTurnsCsv } from '@/data/export';
import { importSessionFromPicker } from '@/data/import/quick';
import { formatDateTime, formatDuration, formatMetric } from '@/data/format';
import { isMergedSession, sessionDisplayTitle } from '@/data/session-display';
import { turnStats } from '@/data/serialize';
import { readGpsPoints } from '@/data/raw';
import { deleteSession, getSession, updateSessionTitle } from '@/data/session-store';
import type { DeviceRole, SessionMeta, SessionTurn } from '@/data/session-types';

function sideLabel(side: 'left' | 'right'): string {
  return side === 'left' ? 'Sx' : 'Dx';
}

function roleLabel(role: DeviceRole): string | null {
  if (role === 'left') {
    return 'gamba sinistra';
  }
  if (role === 'right') {
    return 'gamba destra';
  }
  return null;
}

function meanOf(values: number[]): number {
  const valid = values.filter((value) => Number.isFinite(value));
  return valid.length > 0 ? valid.reduce((sum, value) => sum + value, 0) / valid.length : NaN;
}

interface ViewMetrics {
  speedKmh: number;
  turnDurationS: number;
  turnCount: number;
  leftTurns: number;
  rightTurns: number;
  carvingPercent: number;
  durationS: number;
  rateHz: number;
  gapPct: number;
  slipMeanDeg: number;
  edgeAngleMaxDeg: number;
  radiusMeanM: number;
  loadPeakG: number;
  vibrationMeanG2: number;
  quality: 'high' | 'low';
}

function metricsFromMeta(meta: SessionMeta): ViewMetrics {
  const stats = turnStats(meta.turns);
  const summary = meta.summary;
  const durationS = summary?.durationS ?? 0;
  const rateHz = summary?.rateHz ?? 0;
  const gapPct = summary?.gapPct ?? 0;
  return {
    // Velocita' salvata dall'export originale (sessioni importate): senza,
    // qui sarebbe sempre "n/d" anche con GPS. Null/assente = NaN.
    speedKmh:
      typeof summary?.speedMeanKmh === 'number' && Number.isFinite(summary.speedMeanKmh)
        ? summary.speedMeanKmh
        : NaN,
    turnDurationS: meanOf(
      meta.turns.map((turn) => turn.durationS ?? NaN)
    ),
    turnCount: stats.turnCount,
    leftTurns: stats.leftTurns,
    rightTurns: stats.rightTurns,
    carvingPercent: stats.carvingPercent,
    durationS,
    rateHz,
    gapPct,
    slipMeanDeg: stats.slipMeanDeg,
    edgeAngleMaxDeg: stats.edgeAngleMaxDeg,
    radiusMeanM: stats.radiusMeanM,
    loadPeakG: stats.loadPeakG,
    vibrationMeanG2: stats.vibrationMeanG2,
    quality: gapPct <= 10 && rateHz >= 80 ? 'high' : 'low',
  };
}

function metricsFromAnalysis(meta: SessionMeta, analysis: StoredAnalysis): ViewMetrics {
  const metrics = analysis.metrics;
  return {
    speedKmh: Number.isFinite(metrics.speedMeanMps) ? metrics.speedMeanMps * 3.6 : NaN,
    turnDurationS: meanOf(metrics.turns.map((turn) => turn.durationS)),
    turnCount: metrics.turnCount,
    leftTurns: metrics.leftTurns,
    rightTurns: metrics.rightTurns,
    carvingPercent: metrics.carvingPercent,
    durationS: metrics.durationS,
    rateHz: metrics.rateHz,
    gapPct: analysis.gapPct,
    slipMeanDeg: metrics.slipMeanDeg,
    edgeAngleMaxDeg: metrics.edgeAngleMaxDeg,
    radiusMeanM: metrics.radiusMeanM,
    loadPeakG: metrics.loadPeakG,
    vibrationMeanG2: metrics.vibrationMeanG2,
    quality: analysis.quality,
  };
}

interface TurnRow {
  side: 'left' | 'right';
  durationS: number | null;
  edgeAngleMaxDeg: number | null;
  slipApexDeg: number | null;
  radiusM: number | null;
  loadApexG: number | null;
  loadMaxG: number | null;
  carving: boolean;
}

function turnsFromAnalysis(analysis: StoredAnalysis): TurnRow[] {
  return analysis.metrics.turns.map((turn) => ({
    side: turn.side,
    durationS: turn.durationS,
    edgeAngleMaxDeg: turn.edgeAngleMaxDeg,
    slipApexDeg: turn.slipApexDeg,
    radiusM: turn.radiusM,
    loadApexG: turn.loadApexG,
    loadMaxG: turn.loadMaxG,
    carving: turn.carving,
  }));
}

function turnsFromMeta(turns: SessionTurn[]): TurnRow[] {
  return turns.map((turn) => ({
    side: turn.side,
    durationS: turn.durationS,
    edgeAngleMaxDeg: turn.edgeAngleMaxDeg,
    slipApexDeg: turn.slipApexDeg,
    radiusM: turn.radiusM,
    loadApexG: turn.loadApexG,
    loadMaxG: turn.loadMaxG,
    carving: turn.carving,
  }));
}

/** Valore o "n/d" esplicito: un trattino da solo non dice perche' manca. */
function fmtNd(value: number | null | undefined, digits = 0, unit = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'n/d';
  }
  return formatMetric(value, digits, unit);
}

function sideArrow(side: 'left' | 'right'): string {
  return side === 'left' ? '←' : '→';
}

export default function SessionScreen() {
  const theme = useTheme();
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const params = useLocalSearchParams<{ id: string }>();
  const id = params.id;

  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [gpsInfo, setGpsInfo] = useState<{
    count: number;
    accuracyM: number | null;
    hasSpeed: boolean;
  } | null>(null);
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const stored = getSession(id);
      if (!stored) {
        if (!cancelled) {
          setError('Sessione non trovata.');
          setLoading(false);
        }
        return;
      }
      if (!cancelled) {
        setMeta(stored);
      }
      if (stored.gps) {
        const points = readGpsPoints(stored.id);
        const accuracies = points
          .map((point) => point.accuracy)
          .filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value));
        if (!cancelled) {
          setGpsInfo({
            count: points.length,
            accuracyM:
              accuracies.length > 0
                ? accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length
                : null,
            hasSpeed: points.some((point) => Number.isFinite(point.speed ?? NaN) && (point.speed as number) >= 0),
          });
        }
      }
      try {
        const result = analyzeStoredSession(stored);
        if (!cancelled) {
          setAnalysis(result);
        }
      } catch (cause) {
        console.warn('curve: analisi fallita', cause);
        if (!cancelled) {
          setError('Analisi non riuscita: dati grezzi illeggibili.');
        }
      }
      if (!cancelled) {
        setLoading(false);
      }
    }, 50);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);

  // Tornando dal merge la sessione e' cambiata: ricarica il meta al focus.
  useFocusEffect(
    useCallback(() => {
      const stored = getSession(id);
      if (stored) {
        setMeta(stored);
      }
    }, [id])
  );

  const startRename = useCallback(() => {
    if (!meta) {
      return;
    }
    setTitleDraft(meta.title ?? sessionDisplayTitle(meta));
    setRenaming(true);
  }, [meta]);

  const saveRename = useCallback(() => {
    const saved = updateSessionTitle(id, titleDraft);
    if (saved) {
      setMeta(saved);
    }
    setRenaming(false);
  }, [id, titleDraft]);

  const cancelRename = useCallback(() => {
    setRenaming(false);
  }, []);

  const handleDelete = useCallback(() => {
    Alert.alert(
      'Eliminare la sessione?',
      'I dati grezzi e le metriche verranno rimossi dal telefono. Non è reversibile.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            deleteSession(id);
            router.back();
          },
        },
      ]
    );
  }, [id]);

  const share = useCallback(
    (kind: 'json' | 'csv' | 'raw') => {
      if (!meta) {
        return;
      }
      const action =
        kind === 'json'
          ? shareSessionJson(meta, analysis)
          : kind === 'csv'
            ? shareTurnsCsv(meta, analysis)
            : shareRawSession(meta);
      void action
        .then((ok) => {
          if (!ok) {
            Alert.alert('Condivisione non disponibile', 'Lo share sheet non è disponibile.');
          }
        })
        .catch((cause) => {
          console.warn('curve: export fallito', cause);
          Alert.alert('Export fallito', 'Non è stato possibile creare il file.');
        });
    },
    [analysis, meta]
  );

  const importOtherLeg = useCallback(() => {
    setImporting(true);
    void importSessionFromPicker()
      .then((result) => {
        if (result.status === 'ok') {
          router.push(`/merge/${id}`);
        } else if (result.status === 'error') {
          Alert.alert('Import non riuscito', result.message);
        }
      })
      .catch((cause) => {
        console.warn('curve: import altra gamba fallito', cause);
        Alert.alert('Import non riuscito', 'Il file non è leggibile.');
      })
      .finally(() => setImporting(false));
  }, [id]);


  const hasRaw = (analysis?.sampleCount ?? 0) > 0;
  const metrics = meta ? (analysis && hasRaw ? metricsFromAnalysis(meta, analysis) : metricsFromMeta(meta)) : null;
  const turns = analysis && hasRaw ? turnsFromAnalysis(analysis) : meta ? turnsFromMeta(meta.turns) : [];
  const gpsUnavailableLabel = !hasRaw
    ? "non incluso nell'import"
    : !meta?.gps || gpsInfo?.count === 0
      ? 'nessun fix GPS'
      : !gpsInfo?.hasSpeed
        ? 'GPS senza velocità'
        : 'serve GPS';
  const tips: Tip[] = metrics
    ? tipsForMetrics({
        turnCount: metrics.turnCount,
        carvingPercent: metrics.carvingPercent,
        slipMeanDeg: metrics.slipMeanDeg,
        loadPeakG: metrics.loadPeakG,
        edgeAngleMaxDeg: metrics.edgeAngleMaxDeg,
        turnDurationS: metrics.turnDurationS,
        radiusMeanM: metrics.radiusMeanM,
        rateHz: metrics.rateHz,
        gapPct: metrics.gapPct,
      })
    : [];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={16} accessibilityRole="button">
            <ThemedText type="small" themeColor="tint">
              Indietro
            </ThemedText>
          </Pressable>
          {renaming ? (
            <>
              <TextInput
                value={titleDraft}
                onChangeText={setTitleDraft}
                onSubmitEditing={saveRename}
                returnKeyType="done"
                autoFocus
                selectTextOnFocus
                accessibilityLabel="Nome della sessione"
                placeholder="Nome della sessione"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.titleInput,
                  { color: theme.text, borderColor: theme.tint, backgroundColor: theme.backgroundElement },
                ]}
              />
              <View style={styles.renameRow}>
                <Pressable onPress={saveRename} hitSlop={8} accessibilityRole="button">
                  <ThemedText type="smallBold" themeColor="tint">
                    Salva nome
                  </ThemedText>
                </Pressable>
                <Pressable onPress={cancelRename} hitSlop={8} accessibilityRole="button">
                  <ThemedText type="small" themeColor="textSecondary">
                    Annulla
                  </ThemedText>
                </Pressable>
                <ThemedText type="small" themeColor="textSecondary">
                  vuoto = nome automatico
                </ThemedText>
              </View>
            </>
          ) : (
            <>
              <ThemedText type="subtitle" style={styles.title}>
                {meta ? sessionDisplayTitle(meta) : 'Sessione'}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {meta
                  ? isMergedSession(meta)
                    ? `Unione salvata di due gambe · ${meta.device.model ?? 'iPhone'}${roleLabel(meta.device.role) ? ` (${roleLabel(meta.device.role)} su questo telefono)` : ''}`
                    : `${formatDateTime(meta.startedAt)} · ${meta.device.model ?? 'iPhone'}${
                        roleLabel(meta.device.role) ? ` · ${roleLabel(meta.device.role)}` : ''
                      }`
                  : '—'}
              </ThemedText>
              {meta && (
                <Pressable
                  onPress={startRename}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Rinomina sessione">
                  <ThemedText type="small" themeColor="tint">
                    ✎ Rinomina
                  </ThemedText>
                </Pressable>
              )}
            </>
          )}
        </View>

        {loading && (
          <ThemedText type="small" themeColor="textSecondary">
            Analisi dei campioni in corso…
          </ThemedText>
        )}

        {error && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="small">{error}</ThemedText>
          </ThemedView>
        )}

        {metrics && (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {meta?.merge && (
              <ThemedView type="backgroundElement" style={[styles.card, styles.mergedBanner]}>
                <View style={styles.mergeHeader}>
                  <ThemedText type="smallBold">✓ Unione gambe Sx + Dx</ThemedText>
                  <ThemedText
                    type="small"
                    style={{
                      color: meta.merge.quality === 'high' ? '#34C759' : theme.warning,
                    }}>
                    qualità {meta.merge.quality === 'high' ? 'buona' : 'bassa'}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  Questa è la sessione unita delle due gambe. La singola gamba registrata
                  sull&apos;altro telefono non compare più in elenco.
                </ThemedText>
                <View style={styles.mergeRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Curve abbinate
                  </ThemedText>
                  <ThemedText type="small">
                    {fmtNd(meta.merge.matchRatePct, 0, '%')} ({meta.merge.matchedTurns}
                    {meta.merge.leftTurnCount != null && meta.merge.rightTurnCount != null
                      ? ` su Sx ${meta.merge.leftTurnCount} / Dx ${meta.merge.rightTurnCount}`
                      : ''}
                    )
                  </ThemedText>
                </View>
                <View style={styles.mergeRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Direzione concorde
                  </ThemedText>
                  <ThemedText type="small">
                    {fmtNd(meta.merge.sideAgreementPct, 0, '%')}
                  </ThemedText>
                </View>
                <View style={styles.mergeRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Differenza edge
                  </ThemedText>
                  <ThemedText type="small">
                    {fmtNd(meta.merge.edgeDiffMeanDeg, 1, '°')} medi ·{' '}
                    {fmtNd(meta.merge.edgeDiffMaxDeg, 1, '°')} max
                  </ThemedText>
                </View>
                <View style={styles.mergeRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Carico esterno/interno
                  </ThemedText>
                  <ThemedText type="small">
                    {Number.isFinite(meta.merge.loadRatioMean ?? NaN)
                      ? `${(meta.merge.loadRatioMean as number).toFixed(1)}:1`
                      : 'n/d'}
                  </ThemedText>
                </View>
                {(meta.merge.leftCoverageS != null || meta.merge.rightCoverageS != null) && (
                  <View style={styles.mergeRow}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Copertura Sx / Dx
                    </ThemedText>
                    <ThemedText type="small">
                      {formatDuration(meta.merge.leftCoverageS ?? 0)} /{' '}
                      {formatDuration(meta.merge.rightCoverageS ?? 0)}
                      {meta.merge.overlapS != null
                        ? ` · sovrapposizione ${formatDuration(meta.merge.overlapS)}`
                        : ''}
                    </ThemedText>
                  </View>
                )}
                {((meta.merge.unmatchedLeftCount ?? 0) > 0 ||
                  (meta.merge.unmatchedRightCount ?? 0) > 0) && (
                  <View style={styles.mergeRow}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Non abbinate
                    </ThemedText>
                    <ThemedText type="small">
                      {meta.merge.unmatchedLeftCount ?? 0} solo Sx ·{' '}
                      {meta.merge.unmatchedRightCount ?? 0} solo Dx
                    </ThemedText>
                  </View>
                )}
                {meta.merge.matches && meta.merge.matches.length > 0 && (
                  <>
                    <ThemedText type="smallBold">Curve abbinate Sx + Dx</ThemedText>
                    {meta.merge.matches.map((match, index) => (
                      <ThemedText key={index} type="small" themeColor="textSecondary">
                        #{index + 1} {sideArrow(match.side)} {sideLabel(match.side)} ·{' '}
                        {fmtNd(match.apexS, 1, 's')} — edge Sx {fmtNd(match.edgeLeftDeg, 0, '°')} /
                        Dx {fmtNd(match.edgeRightDeg, 0, '°')} · carico Sx{' '}
                        {fmtNd(match.loadLeftG, 1, 'g')} / Dx {fmtNd(match.loadRightG, 1, 'g')}
                      </ThemedText>
                    ))}
                  </>
                )}
                {meta.merge.unmatched && meta.merge.unmatched.length > 0 && (
                  <>
                    <ThemedText type="smallBold">Solo in una gamba (non abbinate)</ThemedText>
                    {meta.merge.unmatched.map((turn, index) => (
                      <ThemedText key={index} type="small" themeColor="textSecondary">
                        solo {turn.leg === 'left' ? 'Sx' : 'Dx'} · {sideArrow(turn.side)}{' '}
                        {sideLabel(turn.side)} · {fmtNd(turn.apexS, 1, 's')} — edge{' '}
                        {fmtNd(turn.edgeAngleMaxDeg, 0, '°')} · carico{' '}
                        {fmtNd(turn.loadApexG, 1, 'g')}
                      </ThemedText>
                    ))}
                  </>
                )}
                {meta.merge.warnings.map((warning, index) => (
                  <ThemedText key={index} type="small" themeColor="warning">
                    {warning}
                  </ThemedText>
                ))}
              </ThemedView>
            )}

            <View style={styles.actionGrid}>
              <View style={styles.actionRow}>
                <View style={styles.actionCell}>
                  <PrimaryButton
                    label={importing ? 'Importo…' : 'Importa altra gamba'}
                    variant="secondary"
                    compact
                    disabled={importing}
                    onPress={importOtherLeg}
                  />
                </View>
                <View style={styles.actionCell}>
                  <PrimaryButton
                    label={meta?.merge ? 'Aggiorna unione' : 'Unisci gambe'}
                    compact
                    onPress={() => router.push(`/merge/${id}`)}
                  />
                </View>
              </View>
              <View style={styles.actionRow}>
                <View style={styles.actionCell}>
                  <PrimaryButton
                    label="Esporta JSON"
                    variant="secondary"
                    compact
                    onPress={() => share('json')}
                  />
                </View>
                <View style={styles.actionCell}>
                  <PrimaryButton
                    label="Esporta CSV"
                    variant="secondary"
                    compact
                    onPress={() => share('csv')}
                  />
                </View>
              </View>
              <PrimaryButton
                label="Elimina sessione"
                variant="danger"
                compact
                onPress={handleDelete}
              />
              {hasRaw && (
                <Pressable
                  onPress={() => share('raw')}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.rawLink}>
                  <ThemedText type="small" themeColor="tint">
                    Esporta anche i dati grezzi (NDJSON) ↓
                  </ThemedText>
                </Pressable>
              )}
            </View>

            <ThemedView type="backgroundElement" style={styles.card}>
              <View style={styles.heroRow}>
                <View>
                  <ThemedText type="title" style={styles.bigNumber}>
                    {metrics.turnCount}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    curve ({metrics.leftTurns} Sx / {metrics.rightTurns} Dx)
                  </ThemedText>
                </View>
                <View>
                  <ThemedText type="title" style={styles.bigNumber}>
                    {fmtNd(metrics.carvingPercent, 0, '%')}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    carving
                  </ThemedText>
                </View>
              </View>

              <View style={styles.rows}>
                <Row label="Durata" value={formatDuration(metrics.durationS)} />
                {Number.isFinite(metrics.speedKmh) && (
                  <Row
                    label="Velocità in movimento"
                    value={formatMetric(metrics.speedKmh, 0, 'km/h')}
                  />
                )}
                {meta?.pauses && meta.pauses.length > 0 && (
                  <Row
                    label="Pause in registrazione"
                    value={`${meta.pauses.length} · ${formatDuration(
                      meta.pauses.reduce((sum, pause) => sum + (pause.endS - pause.startS), 0)
                    )}`}
                  />
                )}
                {meta?.merge && (
                  <Row
                    label="Gamba su questo telefono"
                    value={roleLabel(meta.device.role) ?? 'non indicata'}
                  />
                )}
              </View>
              {meta?.merge && (
                <ThemedText type="small" themeColor="textSecondary">
                  Le metriche qui sotto sono quelle della gamba registrata su questo
                  telefono; la simmetria Sx/Dx è nel riquadro in cima.
                </ThemedText>
              )}
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Dati della sciata</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Banda verde = intervallo consigliato. Tocca una voce per la spiegazione.
              </ThemedText>
              <MetricBar range={METRIC_RANGES.carvingPct} value={metrics.carvingPercent} />
              <MetricBar range={METRIC_RANGES.slipDeg} value={Math.abs(metrics.slipMeanDeg)} />
              <MetricBar range={METRIC_RANGES.loadG} value={metrics.loadPeakG} />
              <MetricBar range={METRIC_RANGES.edgeDeg} value={metrics.edgeAngleMaxDeg} />
              <MetricBar
                range={METRIC_RANGES.radiusM}
                value={metrics.radiusMeanM}
                unavailableLabel={gpsUnavailableLabel}
              />
              <MetricBar range={METRIC_RANGES.turnDurationS} value={metrics.turnDurationS} />
              <MetricBar
                range={METRIC_RANGES.speedKmh}
                value={metrics.speedKmh}
                unavailableLabel={gpsUnavailableLabel}
              />
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Qualità dei dati</ThemedText>
              <MetricBar range={METRIC_RANGES.rateHz} value={metrics.rateHz} />
              <MetricBar range={METRIC_RANGES.gapPct} value={metrics.gapPct} />
              {meta?.gps && (
                <View style={styles.mergeRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    GPS
                  </ThemedText>
                  <ThemedText type="small">
                    {!hasRaw
                      ? "non incluso nell'import"
                      : gpsInfo === null || gpsInfo.count === 0
                        ? 'nessun fix salvato'
                        : `${gpsInfo.count} fix${
                            gpsInfo.accuracyM !== null
                              ? ` · ~${gpsInfo.accuracyM.toFixed(0)} m`
                              : ''
                          }${gpsInfo.hasSpeed ? '' : ' · senza velocità'}`}
                  </ThemedText>
                </View>
              )}
            </ThemedView>

            {tips.length > 0 && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold">Suggerimenti</ThemedText>
                {tips.map((tip, index) => (
                  <View key={index} style={styles.tipRow}>
                    <View
                      style={[
                        styles.tipDot,
                        {
                          backgroundColor:
                            tip.tone === 'good'
                              ? '#34C759'
                              : tip.tone === 'warn'
                                ? theme.warning
                                : theme.textSecondary,
                        },
                      ]}
                    />
                    <ThemedText type="small" themeColor="textSecondary" style={styles.tipText}>
                      {tip.text}
                    </ThemedText>
                  </View>
                ))}
              </ThemedView>
            )}

            {!hasRaw && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold">Sessione importata da JSON</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Il file contiene il riepilogo, non i campioni grezzi: le metriche mostrate sono
                  quelle esportate, non ricalcolate.
                </ThemedText>
              </ThemedView>
            )}

            {metrics.quality === 'low' && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold" themeColor="warning">
                  Qualità bassa
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Buchi {formatMetric(metrics.gapPct, 1, '%')} o rate sotto 80 Hz: le metriche
                  sono meno affidabili. Ripeti la registrazione con lo schermo bloccato e il
                  permesso posizione “Sempre”.
                </ThemedText>
              </ThemedView>
            )}

            {analysis && analysis.malformedLines > 0 && (
              <ThemedText type="small" themeColor="warning">
                {analysis.malformedLines} righe grezze scartate perché invalide.
              </ThemedText>
            )}

            {!meta?.calibration && hasRaw && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold">Stima non calibrata</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Il telefono non è stato calibrato sul montaggio: edge e carico dipendono da
                  come era orientato il telefono, non dallo sci. La segmentazione delle curve
                  resta indicativa (una camminata in tasca produce falsi positivi).
                </ThemedText>
              </ThemedView>
            )}

            <ThemedText type="smallBold" style={styles.sectionTitle}>
              {meta?.merge
                ? `Curve — ${roleLabel(meta.device.role) ?? 'gamba'} di questo telefono`
                : 'Curve'}
            </ThemedText>

            {turns.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                Nessuna curva rilevata. Le soglie non sono ancora validate: prova con un
                cambio di direzione netto (anche a piedi) o controlla la qualità del segnale.
              </ThemedText>
            ) : (
              turns.map((turn, index) => (
                <ThemedView key={index} type="backgroundElement" style={styles.turnRow}>
                  <View style={styles.turnMain}>
                    <ThemedText type="smallBold">
                      #{index + 1} {sideArrow(turn.side)} {sideLabel(turn.side)} ·{' '}
                      {fmtNd(turn.durationS, 1, 's')}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      edge {fmtNd(turn.edgeAngleMaxDeg, 0, '°')} · slip{' '}
                      {fmtNd(turn.slipApexDeg, 0, '°')} · carico{' '}
                      {fmtNd(turn.loadMaxG ?? turn.loadApexG, 1, 'g')} · raggio{' '}
                      {fmtNd(turn.radiusM, 1, 'm')}
                    </ThemedText>
                  </View>
                  <ThemedText
                    type="small"
                    themeColor={
                      Number.isFinite(turn.slipApexDeg ?? NaN)
                        ? turn.carving
                          ? 'tint'
                          : 'warning'
                        : 'textSecondary'
                    }>
                    {Number.isFinite(turn.slipApexDeg ?? NaN)
                      ? turn.carving
                        ? 'carve'
                        : 'skid'
                      : 'slip n/d'}
                  </ThemedText>
                </ThemedView>
              ))
            )}

            <ThemedText type="small" themeColor="textSecondary" style={styles.disclaimer}>
              Metriche sperimentali, soglie non validate sulla neve. Il raggio richiede il GPS;
              il femore non è lo sci: edge e carico sono stime.
            </ThemedText>
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="small">{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
  },
  titleInput: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  renameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    flexWrap: 'wrap',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.four,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  heroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: Spacing.two,
  },
  bigNumber: {
    fontSize: 40,
    lineHeight: 44,
  },
  rows: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  sectionTitle: {
    marginTop: Spacing.two,
  },
  turnRow: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  turnMain: {
    gap: Spacing.half,
    flexShrink: 1,
  },
  tipRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'flex-start',
  },
  tipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
  },
  tipText: {
    flex: 1,
  },
  mergeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mergeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  disclaimer: {
    textAlign: 'center',
  },
  mergedBanner: {
    borderWidth: 1,
    borderColor: '#34C759',
  },
  actionGrid: {
    gap: Spacing.two,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  actionCell: {
    flex: 1,
  },
  rawLink: {
    alignItems: 'center',
    paddingVertical: Spacing.one,
  },
});
