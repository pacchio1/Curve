import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { analyzeStoredSession, type StoredAnalysis } from '@/data/analyze-session';
import { shareMergedLegs } from '@/data/export';
import { formatDateTime, formatDuration, formatMetric } from '@/data/format';
import { isMergedSession } from '@/data/session-display';
import { importSessionFromPicker } from '@/data/import/quick';
import { deleteSession, getSession, listSessions, updateSessionMerge } from '@/data/session-store';
import type { SessionMeta } from '@/data/session-types';
import { mergeLegs, type MergeLeg, type MergeResult } from '@/engine/merge';
import { useTheme } from '@/hooks/use-theme';

function oppositeSide(side: 'left' | 'right'): 'left' | 'right' {
  return side === 'left' ? 'right' : 'left';
}

function roleLabel(role: SessionMeta['device']['role']): string {
  return role === 'left' ? 'gamba sinistra' : role === 'right' ? 'gamba destra' : 'un telefono';
}

function startedAtMs(meta: SessionMeta): number {
  const value = Date.parse(meta.startedAt);
  return Number.isFinite(value) ? value : 0;
}

function legFromAnalysis(meta: SessionMeta, analysis: StoredAnalysis): MergeLeg {
  const role = meta.device.role === 'left' ? 'left' : 'right';
  return {
    role,
    startedAtMs: startedAtMs(meta),
    // Copertura reale: se una registrazione si e' interrotta a meta', il merge
    // deve dirlo invece di fingere simmetria sull'intera durata.
    durationS: analysis.metrics.durationS,
    turns: analysis.turnWindows.map((window, index) => {
      const turn = analysis.metrics.turns[index];
      return {
        side: window.side,
        startS: window.startS,
        endS: window.endS,
        apexS: window.apexS,
        edgeAngleMaxDeg: turn?.edgeAngleMaxDeg ?? NaN,
        loadApexG: turn?.loadMaxG ?? turn?.loadApexG ?? NaN,
        durationS: turn?.durationS ?? NaN,
      };
    }),
  };
}

function legFromMeta(meta: SessionMeta): MergeLeg {
  const role = meta.device.role === 'left' ? 'left' : 'right';
  return {
    role,
    startedAtMs: startedAtMs(meta),
    durationS: meta.summary?.durationS,
    turns: meta.turns.map((turn) => ({
      side: turn.side,
      startS: turn.tStart ?? NaN,
      endS: turn.tEnd ?? NaN,
      apexS: turn.apexT ?? NaN,
      edgeAngleMaxDeg: turn.edgeAngleMaxDeg ?? NaN,
      loadApexG: turn.loadMaxG ?? turn.loadApexG ?? NaN,
      durationS: turn.durationS ?? NaN,
    })),
  };
}

function legOf(meta: SessionMeta, role: 'left' | 'right'): MergeLeg {
  try {
    const analysis = analyzeStoredSession(meta);
    if (analysis.sampleCount > 0) {
      return { ...legFromAnalysis(meta, analysis), role };
    }
  } catch (cause) {
    console.warn('curve: analisi per merge fallita', cause);
  }
  return { ...legFromMeta(meta), role };
}

function qualityLabel(quality: MergeResult['quality']): { text: string; tone: 'good' | 'warn' } {
  return quality === 'high'
    ? { text: 'buona', tone: 'good' }
    : { text: 'bassa', tone: 'warn' };
}

export default function MergeScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string }>();
  const current = useMemo(() => getSession(params.id), [params.id]);
  const [currentSide, setCurrentSide] = useState<'left' | 'right'>(
    current?.device.role === 'right' ? 'right' : 'left'
  );
  const [sessions, setSessions] = useState(() => listSessions());

  const candidates = useMemo(() => {
    if (!current) {
      return [];
    }
    const currentStart = startedAtMs(current);
    return sessions
      // Una sessione gia' unita non e' una gamba singola: non si ri-unisce.
      .filter((session) => session.id !== current.id && !isMergedSession(session))
      .sort((a, b) => Math.abs(startedAtMs(a) - currentStart) - Math.abs(startedAtMs(b) - currentStart));
  }, [current, sessions]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<MergeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);

  const importLeg = useCallback(() => {
    setImporting(true);
    void importSessionFromPicker()
      .then((outcome) => {
        if (outcome.status === 'ok') {
          setSessions(listSessions());
          setSelectedId(outcome.id);
          setResult(null);
        } else if (outcome.status === 'error') {
          Alert.alert('Import non riuscito', outcome.message);
        }
      })
      .catch((cause) => {
        console.warn('curve: import altra gamba fallito', cause);
        Alert.alert('Import non riuscito', 'Il file non è leggibile.');
      })
      .finally(() => setImporting(false));
  }, []);

  // Con un solo candidato lo seleziona da solo, senza stato derivato in un effect.
  const activeId = selectedId ?? (candidates.length === 1 ? candidates[0].id : null);
  const selected = candidates.find((session) => session.id === activeId) ?? null;

  // Se una delle due sessioni ha gia' il ruolo (registrato o importato), l'altra
  // gamba e' automaticamente l'opposta: niente domande.
  const roleOf = (session: SessionMeta | null): 'left' | 'right' | null =>
    session?.device.role === 'left' || session?.device.role === 'right'
      ? session.device.role
      : null;
  const currentRole = roleOf(current);
  const selectedRole = roleOf(selected);
  const autoSide = currentRole ?? (selectedRole ? oppositeSide(selectedRole) : null);
  const effectiveSide = autoSide ?? currentSide;
  const rolesConflict = currentRole !== null && selectedRole !== null && currentRole === selectedRole;

  const runMerge = useCallback(() => {
    if (!current || !selected) {
      return;
    }
    setBusy(true);
    setResult(null);
    setTimeout(() => {
      try {
        const merged = mergeLegs(
          legOf(current, effectiveSide),
          legOf(selected, oppositeSide(effectiveSide))
        );
        setResult(merged);
      } catch (cause) {
        console.warn('curve: merge fallito', cause);
        Alert.alert('Unione non riuscita', 'I dati di una delle due sessioni non sono leggibili.');
      } finally {
        setBusy(false);
      }
    }, 50);
  }, [current, effectiveSide, selected]);

  const saveMerge = useCallback(() => {
    if (!current || !selected || !result) {
      return;
    }
    Alert.alert(
      'Salvare l’unione?',
      `Questa sessione diventa “Unione gambe Sx + Dx” e sarà l’unica a restare in elenco per questa run. La singola gamba del ${formatDateTime(selected.startedAt)} verrà rimossa da questo telefono (l’altro telefono conserva la sua copia).`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Unisci e salva',
          onPress: () => {
            const finite = (value: number) => (Number.isFinite(value) ? value : null);
            const leftMeta = effectiveSide === 'left' ? current : selected;
            const rightMeta = effectiveSide === 'right' ? current : selected;
            const saved = updateSessionMerge(current.id, {
              otherSessionId: selected.id,
              quality: result.quality,
              matchRatePct: finite(result.matchRatePct),
              sideAgreementPct: finite(result.sideAgreementPct),
              edgeDiffMeanDeg: finite(result.edgeDiffMeanDeg),
              edgeDiffMaxDeg: finite(result.edgeDiffMaxDeg),
              loadRatioMean: finite(result.loadRatioMean),
              durationDiffMeanS: finite(result.durationDiffMeanS),
              matchedTurns: result.matches.length,
              leftSessionId: leftMeta.id,
              rightSessionId: rightMeta.id,
              leftTurnCount: result.leftTurnCount,
              rightTurnCount: result.rightTurnCount,
              unmatchedLeftCount: result.unmatchedLeft.length,
              unmatchedRightCount: result.unmatchedRight.length,
              leftCoverageS: finite(result.leftCoverageS),
              rightCoverageS: finite(result.rightCoverageS),
              overlapS: finite(result.overlapS),
              matches: result.matches.map((match) => ({
                side: match.side,
                apexS: finite(match.apexS),
                lagS: finite(match.lagS),
                edgeLeftDeg: finite(match.edgeLeftDeg),
                edgeRightDeg: finite(match.edgeRightDeg),
                edgeDiffDeg: finite(match.edgeDiffDeg),
                loadLeftG: finite(match.loadLeftG),
                loadRightG: finite(match.loadRightG),
                outerLoadG: finite(match.outerLoadG),
                innerLoadG: finite(match.innerLoadG),
                loadRatio: finite(match.loadRatio),
                durationLeftS: finite(match.durationLeftS),
                durationRightS: finite(match.durationRightS),
                sideAgreement: match.sideAgreement,
              })),
              unmatched: [...result.unmatchedLeft, ...result.unmatchedRight].map((turn) => ({
                leg: turn.leg,
                side: turn.side,
                apexS: finite(turn.apexS),
                durationS: finite(turn.durationS),
                edgeAngleMaxDeg: finite(turn.edgeAngleMaxDeg),
                loadApexG: finite(turn.loadApexG),
              })),
              warnings: result.warnings,
              savedAt: new Date().toISOString(),
            }, effectiveSide);
            if (!saved) {
              Alert.alert('Salvataggio non riuscito', 'La sessione non è stata aggiornata.');
              return;
            }
            // Resta solo l'unione: via la copia della singola gamba da questo
            // telefono. Se la cancellazione fallisce l'unione e' comunque
            // salvata: avvisiamo, la singola si puo' eliminare a mano.
            if (!deleteSession(selected.id)) {
              Alert.alert(
                'Unione salvata',
                'Non sono riuscito a rimuovere la singola gamba: eliminala a mano dalla sua schermata.'
              );
              return;
            }
            router.back();
          },
        },
      ]
    );
  }, [current, effectiveSide, result, selected]);

  const share = useCallback(() => {
    if (!current || !selected || !result) {
      return;
    }
    void shareMergedLegs({
      left: effectiveSide === 'left' ? current : selected,
      right: effectiveSide === 'right' ? current : selected,
      result,
    })
      .then((ok) => {
        if (!ok) {
          Alert.alert('Condivisione non disponibile', 'Lo share sheet non è disponibile.');
        }
      })
      .catch((cause) => {
        console.warn('curve: export merge fallito', cause);
        Alert.alert('Export fallito', 'Non è stato possibile creare il file.');
      });
  }, [current, effectiveSide, result, selected]);

  if (!current) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <ThemedText type="small">Sessione non trovata.</ThemedText>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const quality = result ? qualityLabel(result.quality) : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={16} accessibilityRole="button">
            <ThemedText type="small" themeColor="tint">
              Indietro
            </ThemedText>
          </Pressable>
          <ThemedText type="subtitle" style={styles.title}>
            Unisci gambe
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatDateTime(current.startedAt)}. Scegli quale gamba è questo telefono e la
            registrazione dell&apos;altra: devono essere partite insieme.
          </ThemedText>
          {isMergedSession(current) && (
            <ThemedText type="small" themeColor="warning">
              Questa sessione è già l’unione Sx + Dx di una run precedente: salvando una
              nuova unione sostituisci quella salvata.
            </ThemedText>
          )}
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <ThemedView type="backgroundElement" style={styles.card}>
            {autoSide !== null ? (
              <>
                <ThemedText type="smallBold">
                  Questo telefono: gamba {autoSide === 'left' ? 'sinistra' : 'destra'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Dedotta dal ruolo dell&apos;altra sessione: l&apos;altra gamba è
                  automaticamente {autoSide === 'left' ? 'destra' : 'sinistra'}.
                </ThemedText>
              </>
            ) : (
              <>
                <ThemedText type="smallBold">Questo telefono è la gamba</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Nessuna delle due sessioni ha un ruolo salvato: scegli tu.
                </ThemedText>
                <View style={styles.sideRow}>
                  {(['left', 'right'] as const).map((side) => {
                    const active = side === currentSide;
                    return (
                      <Pressable
                        key={side}
                        onPress={() => {
                          setCurrentSide(side);
                          setResult(null);
                        }}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.sideChip,
                          active && { borderColor: theme.tint },
                          pressed && styles.pressed,
                        ]}>
                        <ThemedText type="small" themeColor={active ? 'tint' : 'textSecondary'}>
                          {side === 'left' ? 'Sinistra' : 'Destra'}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
            {rolesConflict && (
              <ThemedText type="small" themeColor="warning">
                Entrambe le sessioni dicono di essere la stessa gamba: controlla i ruoli o
                riregistra una delle due.
              </ThemedText>
            )}
            <PrimaryButton
              label={importing ? 'Importo…' : 'Importa sessione altra gamba (JSON)'}
              variant="secondary"
              disabled={importing}
              onPress={importLeg}
            />
          </ThemedView>

          {candidates.length === 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Nessuna sessione dell&apos;altra gamba</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Registra con il secondo telefono (anche senza scegliere un ruolo) e importa
                qui il suo JSON esportato, oppure copia la sessione via USB.
              </ThemedText>
            </ThemedView>
          ) : (
            candidates.map((session) => {
              const active = session.id === activeId;
              return (
                <Pressable
                  key={session.id}
                  onPress={() => setSelectedId(session.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [pressed && styles.pressed]}>
                  <ThemedView
                    type="backgroundElement"
                    style={[styles.candidate, active && { borderColor: theme.tint, borderWidth: 1 }]}>
                    <View style={styles.candidateMain}>
                      <ThemedText type="smallBold">{formatDateTime(session.startedAt)}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {session.device.role !== 'single'
                          ? `${roleLabel(session.device.role)} · `
                          : ''}
                        {session.summary
                          ? ` · ${formatDuration(session.summary.durationS)} · ${session.summary.rateHz.toFixed(0)} Hz`
                          : ''}
                        {session.status === 'interrupted' ? ' · interrotta' : ''}
                      </ThemedText>
                    </View>
                    {active && (
                      <ThemedText type="small" themeColor="tint">
                        scelta
                      </ThemedText>
                    )}
                  </ThemedView>
                </Pressable>
              );
            })
          )}

          {candidates.length > 0 && (
            <PrimaryButton
              label={busy ? 'Unione…' : 'Unisci le due registrazioni'}
              disabled={busy || !selected}
              onPress={runMerge}
            />
          )}

          {result && (
            <>
              <ThemedView type="backgroundElement" style={styles.card}>
                <View style={styles.resultHeader}>
                  <ThemedText type="smallBold">Risultato</ThemedText>
                  {quality && (
                    <ThemedText
                      type="small"
                      style={{ color: quality.tone === 'good' ? '#34C759' : theme.warning }}>
                      qualità {quality.text}
                    </ThemedText>
                  )}
                </View>
                <Row label="Curve abbinate" value={formatMetric(result.matchRatePct, 0, '%')} />
                <Row
                  label="Direzione concorde"
                  value={formatMetric(result.sideAgreementPct, 0, '%')}
                />
                <Row
                  label="Differenza edge"
                  value={`${formatMetric(result.edgeDiffMeanDeg, 1, '°')} medi · ${formatMetric(result.edgeDiffMaxDeg, 1, '°')} max`}
                />
                <Row
                  label="Carico esterno/interno"
                  value={Number.isFinite(result.loadRatioMean) ? `${result.loadRatioMean.toFixed(1)}:1` : 'n/d'}
                />
                <Row
                  label="Differenza durata"
                  value={formatMetric(result.durationDiffMeanS, 2, 's')}
                />
                <Row
                  label="Curve solo Sx / solo Dx"
                  value={`${result.unmatchedLeft.length} / ${result.unmatchedRight.length}`}
                />
                <Row
                  label="Copertura Sx / Dx"
                  value={`${formatDuration(result.leftCoverageS)} / ${formatDuration(result.rightCoverageS)}`}
                />
                <Row
                  label="Sovrapposizione"
                  value={`${formatDuration(result.overlapS)} · copertura ${formatMetric(result.coveragePct, 0, '%')}`}
                />
                <ThemedText type="small" themeColor="textSecondary">
                  Riferimenti: simmetria edge ottima sotto 2°, buona sotto 5°; carico 2,3:1
                  buon livello, 4:1 avanzato.
                </ThemedText>
              </ThemedView>

              {result.warnings.map((warning, index) => (
                <ThemedText key={index} type="small" themeColor="warning">
                  {warning}
                </ThemedText>
              ))}

              <PrimaryButton
                label="Unisci e salva"
                accessibilityLabel="Unisci le due gambe, salva l'unione come unica sessione e rimuovi la singola gamba"
                onPress={saveMerge}
              />
              <PrimaryButton label="Esporta unione (JSON)" variant="secondary" onPress={share} />

              {result.matches.length > 0 && (
                <>
                  <ThemedText type="smallBold">Curve abbinate</ThemedText>
                  {result.matches.map((match, index) => (
                    <ThemedView key={index} type="backgroundElement" style={styles.turnRow}>
                      <ThemedText type="smallBold">
                        #{index + 1} · {match.side === 'left' ? 'Sx' : 'Dx'} ·{' '}
                        {formatMetric(match.apexS, 1, 's')}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        edge Sx {formatMetric(match.edgeLeftDeg, 0, '°')} / Dx{' '}
                        {formatMetric(match.edgeRightDeg, 0, '°')} · carico Sx{' '}
                        {formatMetric(match.loadLeftG, 1, 'g')} / Dx{' '}
                        {formatMetric(match.loadRightG, 1, 'g')}
                      </ThemedText>
                    </ThemedView>
                  ))}
                </>
              )}

              {(result.unmatchedLeft.length > 0 || result.unmatchedRight.length > 0) && (
                <>
                  <ThemedText type="smallBold">Curve non abbinate</ThemedText>
                  {[...result.unmatchedLeft, ...result.unmatchedRight].map((turn, index) => (
                    <ThemedView key={index} type="backgroundElement" style={styles.turnRow}>
                      <ThemedText type="smallBold">
                        solo {turn.leg === 'left' ? 'Sx' : 'Dx'} ·{' '}
                        {turn.side === 'left' ? '← Sx' : '→ Dx'} ·{' '}
                        {formatMetric(turn.apexS, 1, 's')}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        edge {formatMetric(turn.edgeAngleMaxDeg, 0, '°')} · carico{' '}
                        {formatMetric(turn.loadApexG, 1, 'g')}
                      </ThemedText>
                    </ThemedView>
                  ))}
                </>
              )}

              <ThemedText type="small" themeColor="textSecondary">
                “Unisci e salva” trasforma questa sessione nell’unione Sx + Dx e rimuove
                la singola gamba da questo telefono.
              </ThemedText>
            </>
          )}
        </ScrollView>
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.four,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  candidate: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  candidateMain: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  turnRow: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.half,
  },
  pressed: {
    opacity: 0.7,
  },
  sideRow: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  sideChip: {
    flex: 1,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.5)',
    alignItems: 'center',
  },
});
