import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { formatDuration } from '@/data/format';
import { createSession, finalizeSession, type SessionWriter } from '@/data/session-store';
import type { DeviceRole, SessionSummary } from '@/data/session-types';
import { useBatteryLevel } from '@/hooks/use-battery';
import { useTheme } from '@/hooks/use-theme';
import {
  getLocationPermissions,
  requestLocationPermissions,
  startBackgroundGps,
  stopBackgroundGps,
  type LocationPermissions,
} from '@/sensors/background-location';
import { ImuRecorder } from '@/sensors/recorder';
import type { StreamStatsSnapshot } from '@/sensors/stream-stats';

const TARGET_HZ = 100;
const COUNTDOWN_S = 3;
const WARN_RATE_HZ = 80;
const WARN_GAP_PCT = 5;

type Phase = 'idle' | 'countdown' | 'recording' | 'saved';

function summaryFromStats(stats: StreamStatsSnapshot): SessionSummary {
  return {
    samples: stats.samples,
    durationS: stats.elapsedS,
    // Rate recente: il media sull'intera sessione e' falsato dalle pause.
    rateHz: stats.rateHz,
    gapCount: stats.gapCount,
    gapDurationS: stats.gapDurationS,
    gapPct: stats.gapPct,
    maxGapS: stats.maxGapS,
  };
}

function gpsRowValue(phase: Phase, gpsActive: boolean, savedGps: boolean | null): string {
  if (phase === 'saved') {
    return savedGps ? 'usato nella sessione' : 'non usato';
  }
  return gpsActive ? 'attivo in background' : 'spento';
}

export default function RecordScreen() {
  const battery = useBatteryLevel();

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [role, setRole] = useState<DeviceRole>('single');
  const [countdown, setCountdown] = useState(COUNTDOWN_S);
  const [stats, setStats] = useState<StreamStatsSnapshot | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [permissions, setPermissions] = useState<LocationPermissions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; summary: SessionSummary; gps: boolean } | null>(
    null
  );

  const recorderRef = useRef<ImuRecorder | null>(null);
  const writerRef = useRef<SessionWriter | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uiTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const clearUiTimer = useCallback(() => {
    if (uiTimerRef.current) {
      clearInterval(uiTimerRef.current);
      uiTimerRef.current = null;
    }
  }, []);

  const stopRecorder = useCallback(
    (status: 'complete' | 'interrupted'): { id: string; summary: SessionSummary } | null => {
      const recorder = recorderRef.current;
      const writer = writerRef.current;
      const id = sessionIdRef.current;

      clearUiTimer();

      if (!recorder || !id) {
        return null;
      }

      const final = recorder.stop();
      const pauses = recorder.getPauses();
      recorderRef.current = null;
      writer?.flush();
      writerRef.current = null;

      const summary = summaryFromStats(final);
      finalizeSession(id, summary, status, undefined, pauses);
      sessionIdRef.current = null;
      return { id, summary };
    },
    [clearUiTimer]
  );

  const handlePause = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) {
      return;
    }
    recorder.pause();
    setPaused(true);
  }, []);

  const handleResume = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) {
      return;
    }
    recorder.resume();
    setPaused(false);
  }, []);

  const handleStop = useCallback(async () => {
    const gpsWasActive = gpsActive;
    const result = stopRecorder('complete');
    await stopBackgroundGps();
    setGpsActive(false);
    if (!result) {
      return;
    }
    const { id, summary } = result;
    setPaused(false);
    setStats({
      samples: summary.samples,
      elapsedS: summary.durationS,
      rateHz: summary.rateHz,
      meanRateHz: summary.rateHz,
      gapCount: summary.gapCount,
      gapDurationS: summary.gapDurationS,
      gapPct: summary.gapPct,
      maxGapS: summary.maxGapS,
    });
    setSaved({ id, summary, gps: gpsWasActive });
    setPhase('saved');
  }, [gpsActive, stopRecorder]);

  const beginRecording = useCallback(
    async (gpsRequested: boolean) => {
      const appVersion = Constants.expoConfig?.version ?? '0.0.0';
      const recorder = new ImuRecorder({
        targetHz: TARGET_HZ,
        onSamples: (samples) => writerRef.current?.addSamples(samples),
        onStats: (next) => {
          if (mountedRef.current) {
            setStats(next);
          }
        },
        onError: (cause) => {
          if (mountedRef.current) {
            setError(cause instanceof Error ? cause.message : 'Errore dei sensori');
          }
        },
      });

      const available = await recorder.isAvailable();
      if (!mountedRef.current) {
        return;
      }
      if (!available) {
        setError('Accelerometro o giroscopio non disponibili su questo dispositivo.');
        setPhase('idle');
        return;
      }

      const { meta, writer } = createSession({
        appVersion,
        device: {
          model: Device.modelName ?? null,
          osVersion: Device.osVersion ?? null,
          role,
        },
        targetRateHz: TARGET_HZ,
        gps: gpsRequested,
      });

      sessionIdRef.current = meta.id;
      writerRef.current = writer;

      let gpsRunning = false;
      if (gpsRequested) {
        gpsRunning = await startBackgroundGps(meta.id);
      }
      if (!mountedRef.current) {
        recorder.stop();
        writer.flush();
        await stopBackgroundGps();
        finalizeSession(meta.id, summaryFromStats(recorder.getStats()), 'interrupted');
        sessionIdRef.current = null;
        writerRef.current = null;
        return;
      }
      setGpsActive(gpsRunning);

      recorderRef.current = recorder;
      const started = await recorder.start();
      if (!started) {
        stopRecorder('interrupted');
        await stopBackgroundGps();
        if (mountedRef.current) {
          setError('Avvio dei sensori fallito. Riprova.');
          setPhase('idle');
        }
        return;
      }

      if (!mountedRef.current) {
        return;
      }
      setError(null);
      setPhase('recording');
      clearUiTimer();
      uiTimerRef.current = setInterval(() => {
        const active = recorderRef.current;
        if (active) {
          setStats(active.getStats());
        }
      }, 500);
    },
    [clearUiTimer, role, stopRecorder]
  );

  const handleStart = useCallback(async () => {
    if (phase !== 'idle') {
      return;
    }
    setError(null);
    clearCountdown();

    const perms = await requestLocationPermissions();
    if (!mountedRef.current) {
      return;
    }
    setPermissions(perms);

    if (!perms.background) {
      // Senza "Sempre" iOS sospende il processo quando lo schermo si blocca:
      // registrare lo stesso produrrebbe una sessione piena di buchi.
      const continueWithout = await new Promise<boolean>((resolve) => {
        Alert.alert(
          perms.foreground ? 'Serve la posizione “Sempre”' : 'Posizione non autorizzata',
          perms.foreground
            ? 'Con “Durante l’uso” iOS sospende i sensori quando blocchi lo schermo. Imposta la posizione su “Sempre” e riprova.'
            : 'La posizione tiene attiva la registrazione a schermo spento. Apri le Impostazioni e scegli “Sempre”.',
          [
            {
              text: 'Apri Impostazioni',
              onPress: () => {
                void Linking.openURL('app-settings:').catch(() => {});
                resolve(false);
              },
            },
            {
              text: 'Solo schermo acceso',
              style: 'cancel',
              onPress: () => resolve(true),
            },
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        );
      });
      if (!continueWithout) {
        return;
      }
    }

    const gpsRequested = perms.background;
    setCountdown(COUNTDOWN_S);
    setPhase('countdown');

    let remaining = COUNTDOWN_S;
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (!mountedRef.current) {
        clearCountdown();
        return;
      }
      if (remaining <= 0) {
        clearCountdown();
        void beginRecording(gpsRequested);
        return;
      }
      setCountdown(remaining);
    }, 1000);
  }, [beginRecording, clearCountdown, phase]);

  const handleCancelCountdown = useCallback(() => {
    clearCountdown();
    setCountdown(COUNTDOWN_S);
    setPhase('idle');
  }, [clearCountdown]);

  const handleBack = useCallback(() => {
    if (phase === 'countdown') {
      handleCancelCountdown();
      return;
    }
    if (phase === 'recording') {
      Alert.alert('Registrazione in corso', 'Vuoi terminare e salvare la sessione?', [
        { text: 'Continua', style: 'cancel' },
        {
          text: 'Termina e salva',
          style: 'destructive',
          onPress: () => {
            void handleStop().then(() => router.replace('/'));
          },
        },
      ]);
      return;
    }
    router.back();
  }, [handleCancelCountdown, handleStop, phase]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearCountdown();
      clearUiTimer();
      if (recorderRef.current) {
        stopRecorder('interrupted');
        void stopBackgroundGps();
      }
    };
  }, [clearCountdown, clearUiTimer, stopRecorder]);

  // Permessi aggiornati all'apertura e al ritorno dalle Impostazioni.
  useEffect(() => {
    const refresh = () => {
      getLocationPermissions()
        .then((next) => {
          if (mountedRef.current) {
            setPermissions(next);
          }
        })
        .catch(() => {});
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => subscription.remove();
  }, []);

  // Scrivi su disco quando l'app va in background: crash recovery.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        recorderRef.current?.flushNow();
        writerRef.current?.flush();
      }
    });
    return () => subscription.remove();
  }, []);

  const elapsed = stats?.elapsedS ?? 0;
  const rate = stats?.rateHz ?? 0;
  const gapPct = stats?.gapPct ?? 0;
  const rateLow = stats !== null && stats.elapsedS > 3 && rate < WARN_RATE_HZ;
  const gapsHigh = stats !== null && stats.elapsedS > 3 && gapPct > WARN_GAP_PCT;
  const showWarning = phase === 'recording' && (rateLow || gapsHigh);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={handleBack} hitSlop={16} accessibilityRole="button">
            <ThemedText type="small" themeColor="tint">
              {phase === 'recording' ? 'Termina' : 'Indietro'}
            </ThemedText>
          </Pressable>
          <ThemedText type="subtitle" style={styles.title}>
            Registra
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Accelerometro e giroscopio a {TARGET_HZ} Hz.
          </ThemedText>
        </View>

        {permissions && !permissions.background && phase !== 'recording' && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold" themeColor="warning">
              Posizione {permissions.foreground ? '“durante l’uso”' : 'non concessa'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Per registrare a schermo spento serve “Sempre”: senza, iOS sospende i sensori
              appena blocchi il telefono.
            </ThemedText>
            <Pressable
              onPress={() => void Linking.openURL('app-settings:').catch(() => {})}
              hitSlop={8}
              accessibilityRole="button">
              <ThemedText type="small" themeColor="tint">
                Apri Impostazioni →
              </ThemedText>
            </Pressable>
          </ThemedView>
        )}

        {error && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="small" themeColor="warning">
              {error}
            </ThemedText>
          </ThemedView>
        )}

        <ThemedView type="backgroundElement" style={styles.card}>
          <View style={styles.timerRow}>
            <ThemedText type="title" style={styles.timer}>
              {formatDuration(elapsed)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {phase === 'recording'
                ? paused
                  ? 'in pausa'
                  : 'registrazione'
                : phase === 'saved'
                  ? 'salvata'
                  : 'pronta'}
            </ThemedText>
          </View>

          <View style={styles.rows}>
            <Row label="Rate" value={`${rate.toFixed(0)} Hz`} />
            <Row label="Campioni" value={String(stats?.samples ?? 0)} />
            <Row label="Buchi" value={`${gapPct.toFixed(1)} %`} />
            <Row
              label="Batteria"
              value={battery === null ? '—' : `${battery} %`}
            />
            <Row label="GPS" value={gpsRowValue(phase, gpsActive, saved?.gps ?? null)} />
          </View>

          {showWarning && (
            <ThemedText type="small" themeColor="warning">
              {rateLow
                ? `Rate sotto ${WARN_RATE_HZ} Hz: la banda 20–45 Hz non è misurabile.`
                : `Buchi oltre il ${WARN_GAP_PCT}%: il segnale ha interruzioni.`}
            </ThemedText>
          )}
        </ThemedView>

        {(rateLow || gapsHigh) && phase === 'recording' && (
          <ThemedText type="small" themeColor="warning" style={styles.hint}>
            Se lo schermo è spento, questo è il test della Fase 2: lascia registrare 5 minuti e
            controlla se i campioni continuano ad arrivare.
          </ThemedText>
        )}

        {phase === 'saved' && saved && (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Sessione salvata</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {saved.summary.samples} campioni, {saved.summary.gapCount} buchi,{' '}
              {saved.summary.rateHz.toFixed(1)} Hz medi.
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {saved.summary.gapPct > WARN_GAP_PCT
                ? saved.gps
                  ? 'Molti buchi anche con GPS attivo: B1 non regge, serve il modulo nativo (B2).'
                  : 'Molti buchi senza GPS in background: non è il test B1. Concedi “Sempre” e ripeti.'
                : saved.gps
                  ? 'Segnale continuo con GPS attivo: B1 regge.'
                  : 'Segnale continuo, ma senza GPS in background: il test va ripetuto con “Sempre”.'}
            </ThemedText>
          </ThemedView>
        )}

        <View style={styles.actions}>
          {phase === 'idle' && (
            <>
              <RolePicker role={role} onChange={setRole} />
              <PrimaryButton label="Inizia registrazione" onPress={() => void handleStart()} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
                Ti verranno chiesti i permessi per movimento e posizione. Il GPS serve a stimare
                velocità e raggio; senza, le metriche IMU funzionano lo stesso.
                {role !== 'single'
                  ? ' Con due telefoni registra una gamba per telefono: le sessioni si uniscono dopo, dalla schermata della sessione.'
                  : ''}
              </ThemedText>
            </>
          )}

          {phase === 'countdown' && (
            <>
              <ThemedText type="title" style={styles.countdown}>
                {countdown}
              </ThemedText>
              <PrimaryButton label="Annulla" variant="secondary" onPress={handleCancelCountdown} />
            </>
          )}

          {phase === 'recording' && (
            <>
              <PrimaryButton
                label={paused ? 'Riprendi' : 'Pausa'}
                variant="secondary"
                onPress={paused ? handleResume : handlePause}
              />
              <PrimaryButton label="Termina e salva" onPress={() => void handleStop()} />
              {!gpsActive && (
                <ThemedText type="small" themeColor="warning" style={styles.note}>
                  GPS in background non attivo: se blocchi lo schermo i campioni potrebbero
                  fermarsi. Questo non è il test B1.
                </ThemedText>
              )}
            </>
          )}

          {phase === 'saved' && (
            <>
              <PrimaryButton label="Torna alla home" onPress={() => router.replace('/')} />
              <PrimaryButton
                label="Nuova sessione"
                variant="secondary"
                onPress={() => {
                  setSaved(null);
                  setStats(null);
                  setPhase('idle');
                }}
              />
            </>
          )}
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const ROLE_OPTIONS: { value: DeviceRole; label: string }[] = [
  { value: 'single', label: 'Un telefono' },
  { value: 'left', label: 'Gamba sinistra' },
  { value: 'right', label: 'Gamba destra' },
];

function RolePicker({ role, onChange }: { role: DeviceRole; onChange: (role: DeviceRole) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.roleBlock}>
      <ThemedText type="smallBold">Ruolo del telefono</ThemedText>
      <View style={styles.roleRow}>
        {ROLE_OPTIONS.map((option) => {
          const active = option.value === role;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.roleChip,
                active && { borderColor: theme.tint },
                pressed && styles.rolePressed,
              ]}>
              <ThemedText type="small" themeColor={active ? 'tint' : 'textSecondary'}>
                {option.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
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
  roleBlock: {
    gap: Spacing.one,
  },
  roleRow: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  roleChip: {
    flex: 1,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.5)',
    alignItems: 'center',
  },
  rolePressed: {
    opacity: 0.7,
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
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
  },
  timer: {
    fontSize: 44,
    lineHeight: 50,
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
  actions: {
    marginTop: 'auto',
    gap: Spacing.two,
  },
  countdown: {
    textAlign: 'center',
    fontSize: 64,
    lineHeight: 72,
  },
  hint: {
    textAlign: 'center',
  },
  note: {
    textAlign: 'center',
  },
});
