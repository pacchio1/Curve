import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { formatDateTime, formatDuration } from '@/data/format';
import { listSessions, recoverInterruptedSessions } from '@/data/session-store';
import type { SessionMeta } from '@/data/session-types';
import { getLocationPermissions, type LocationPermissions } from '@/sensors/background-location';

function locationLabel(permissions: LocationPermissions | null): string {
  if (!permissions) {
    return 'verifica…';
  }
  if (permissions.background) {
    return 'sempre (background ok)';
  }
  if (permissions.foreground) {
    return 'durante l’uso';
  }
  return 'non concessa';
}

function statusLabel(status: SessionMeta['status']): string | null {
  if (status === 'recording') {
    return 'in corso';
  }
  if (status === 'interrupted') {
    return 'interrotta';
  }
  return null;
}

export default function HomeScreen() {
  const version = Constants.expoConfig?.version ?? '0.0.0';

  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [permissions, setPermissions] = useState<LocationPermissions | null>(null);

  useFocusEffect(
    useCallback(() => {
      recoverInterruptedSessions();
      setSessions(listSessions());
      getLocationPermissions().then(setPermissions);
    }, [])
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.hero}>
            <ThemedText type="title">curve</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              versione {version}
            </ThemedText>
          </View>

          <ThemedView type="backgroundElement" style={styles.permissions}>
            <View style={styles.permissionRow}>
              <ThemedText type="small" themeColor="textSecondary">
                Posizione
              </ThemedText>
              <ThemedText type="small">{locationLabel(permissions)}</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Per registrare a schermo spento serve il permesso “Sempre”.
            </ThemedText>
            {permissions && !permissions.background && (
              <Pressable
                onPress={() => void Linking.openURL('app-settings:').catch(() => {})}
                hitSlop={8}
                accessibilityRole="button">
                <ThemedText type="small" themeColor="tint">
                  Apri Impostazioni →
                </ThemedText>
              </Pressable>
            )}
          </ThemedView>
        </View>

        <View style={styles.listHeader}>
          <ThemedText type="smallBold">Sessioni</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {sessions.length === 0 ? 'nessuna' : `${sessions.length}`}
          </ThemedText>
        </View>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {sessions.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              Nessuna sessione. Registra la prima discesa (o prova 5 minuti a piedi).
            </ThemedText>
          ) : (
            sessions.map((session) => {
              const badge = statusLabel(session.status);
              return (
                <Pressable
                  key={session.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/session/${session.id}`)}
                  style={({ pressed }) => [pressed && styles.pressed]}>
                  <ThemedView type="backgroundElement" style={styles.sessionRow}>
                    <View style={styles.sessionMain}>
                      <ThemedText type="smallBold">{formatDateTime(session.startedAt)}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {session.summary
                          ? `${formatDuration(session.summary.durationS)} · ${session.summary.rateHz.toFixed(0)} Hz · buchi ${session.summary.gapPct.toFixed(1)}%`
                          : 'dati non disponibili'}
                      </ThemedText>
                    </View>
                    {badge && (
                      <ThemedText type="small" themeColor="warning">
                        {badge}
                      </ThemedText>
                    )}
                  </ThemedView>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <View style={styles.actions}>
          <View style={styles.actionRow}>
            <View style={styles.actionCell}>
              <PrimaryButton
                label="Nuova sessione"
                onPress={() => router.push('/record')}
                accessibilityLabel="Avvia una nuova registrazione"
              />
            </View>
            <View style={styles.actionCell}>
              <PrimaryButton
                label="Importa CSV/JSON"
                variant="secondary"
                onPress={() => router.push('/import')}
                accessibilityLabel="Importa una sessione da file"
              />
            </View>
          </View>
          <View style={styles.actionRow}>
            <View style={styles.actionCell}>
              <PrimaryButton
                label="Test sensori"
                variant="secondary"
                onPress={() => router.push('/sensors')}
              />
            </View>
            <View style={styles.actionCell}>
              <PrimaryButton
                label="Impostazioni"
                variant="secondary"
                onPress={() => router.push('/settings')}
              />
            </View>
          </View>
        </View>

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
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.one,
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
    alignItems: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  empty: {
    textAlign: 'center',
    marginTop: Spacing.four,
  },
  sessionRow: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
  sessionMain: {
    gap: Spacing.half,
    flexShrink: 1,
  },
  actions: {
    gap: Spacing.two,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  actionCell: {
    flex: 1,
  },
  note: {
    textAlign: 'center',
  },
});
