import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/app-symbol';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { formatDateTime, formatDuration } from '@/data/format';
import {
  isMergedSession,
  mergedHomeSubtitle,
  sessionDisplayTitle,
} from '@/data/session-display';
import { listSessions, recoverInterruptedSessions } from '@/data/session-store';
import type { SessionMeta } from '@/data/session-types';
import { useTheme } from '@/hooks/use-theme';
import { getLocationPermissions, type LocationPermissions } from '@/sensors/background-location';

function statusLabel(status: SessionMeta['status']): string | null {
  if (status === 'recording') {
    return 'in corso';
  }
  if (status === 'interrupted') {
    return 'interrotta';
  }
  return null;
}

type BadgeTone = 'good' | 'warn' | 'info';

interface SessionBadge {
  text: string;
  tone: BadgeTone;
}

function sessionBadge(session: SessionMeta): SessionBadge | null {
  const status = statusLabel(session.status);
  if (status) {
    return { text: status, tone: session.status === 'recording' ? 'info' : 'warn' };
  }
  if (isMergedSession(session)) {
    return {
      text: 'UNITE',
      tone: session.merge?.quality === 'high' ? 'good' : 'warn',
    };
  }
  const summary = session.summary;
  if (!summary) {
    return null;
  }
  if (summary.gapPct > 5 || summary.rateHz < 80) {
    return { text: `buchi ${summary.gapPct.toFixed(0)}%`, tone: 'warn' };
  }
  return { text: 'ok', tone: 'good' };
}

export default function HomeScreen() {
  const theme = useTheme();

  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [permissions, setPermissions] = useState<LocationPermissions | null>(null);

  useFocusEffect(
    useCallback(() => {
      recoverInterruptedSessions();
      setSessions(listSessions());
      getLocationPermissions().then(setPermissions);
    }, [])
  );

  const needsPermission = permissions !== null && !permissions.background;
  const badgeColor = (tone: BadgeTone): string =>
    tone === 'good' ? '#34C759' : tone === 'warn' ? theme.warning : theme.tint;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <ThemedText type="title" style={styles.brand}>
              curve
            </ThemedText>
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Impostazioni">
              <AppSymbol name="gearshape" size={24} color={theme.textSecondary} />
            </Pressable>
          </View>

          {needsPermission && (
            <ThemedView type="backgroundElement" style={styles.permissions}>
              <View style={styles.permissionRow}>
                <ThemedText type="smallBold">Posizione</ThemedText>
                <ThemedText type="small" themeColor="warning">
                  {permissions?.foreground ? 'durante l’uso' : 'non concessa'}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                Per registrare a schermo spento serve il permesso “Sempre”.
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

          <PrimaryButton
            label="+  Nuova sessione"
            onPress={() => router.push('/record')}
            accessibilityLabel="Avvia una nuova registrazione"
          />
        </View>

        <View style={styles.listHeader}>
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Sessioni
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {sessions.length === 0 ? 'nessuna' : `${sessions.length}`}
          </ThemedText>
        </View>

        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}>
          {sessions.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              Nessuna sessione. Registra la prima discesa (o prova 5 minuti a piedi).
            </ThemedText>
          ) : (
            sessions.map((session) => {
              const badge = sessionBadge(session);
              const summary = session.summary;
              return (
                <Pressable
                  key={session.id}
                  accessibilityRole="button"
                  accessibilityLabel={sessionDisplayTitle(session)}
                  onPress={() => router.push(`/session/${session.id}`)}
                  style={({ pressed }) => [pressed && styles.pressed]}>
                  <ThemedView type="backgroundElement" style={styles.sessionRow}>
                    <View style={styles.sessionMain}>
                      <ThemedText type="smallBold" style={styles.sessionDate}>
                        {sessionDisplayTitle(session)}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {isMergedSession(session)
                          ? (mergedHomeSubtitle(session) ??
                            `unione Sx + Dx · ${formatDateTime(session.startedAt)}`)
                          : summary
                            ? `${formatDuration(summary.durationS)} · ${summary.rateHz.toFixed(0)} Hz · ${summary.gapCount === 0 ? 'nessun buco' : `${summary.gapCount} buchi`}`
                            : 'dati non disponibili'}
                      </ThemedText>
                      {session.source !== 'live' && (
                        <ThemedText type="small" themeColor="textSecondary">
                          importata da {session.source === 'csv' ? 'CSV' : session.source}
                        </ThemedText>
                      )}
                    </View>
                    <View style={styles.sessionSide}>
                      {badge && (
                        <ThemedText
                          type="small"
                          style={[styles.badge, { color: badgeColor(badge.tone) }]}>
                          {badge.text}
                        </ThemedText>
                      )}
                      <AppSymbol name="chevron.right" size={14} color={theme.textSecondary} />
                    </View>
                  </ThemedView>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <Pressable
          onPress={() => router.push('/debug')}
          accessibilityRole="button"
          accessibilityLabel="Strumenti di debug"
          style={({ pressed }) => [pressed && styles.pressed]}>
          <ThemedView type="backgroundElement" style={styles.debugRow}>
            <View style={styles.debugMain}>
              <AppSymbol name="ladybug" size={18} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary">
                Debug
              </ThemedText>
            </View>
            <AppSymbol name="chevron.right" size={14} color={theme.textSecondary} />
          </ThemedView>
        </Pressable>

        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          Dati solo sul telefono. Le metriche sono sperimentali e non ancora validate sulla neve.
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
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
    gap: Spacing.three,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    letterSpacing: -1,
  },
  permissions: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.one,
  },
  permissionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  empty: {
    paddingVertical: Spacing.four,
  },
  sessionRow: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sessionMain: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  sessionDate: {
    fontSize: 15,
  },
  sessionSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  badge: {
    fontWeight: '700',
  },
  debugRow: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  debugMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
  note: {
    textAlign: 'center',
  },
});
