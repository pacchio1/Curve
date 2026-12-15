import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/app-symbol';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface DebugEntry {
  title: string;
  description: string;
  route: '/import' | '/sensors' | '/live-debug';
  symbol: 'square.and.arrow.down' | 'waveform.path.ecg' | 'arrow.left.arrow.right';
}

const ENTRIES: DebugEntry[] = [
  {
    title: 'Importa CSV/JSON',
    description: 'Da Sensor Logger, phyphox o export di curve',
    route: '/import',
    symbol: 'square.and.arrow.down',
  },
  {
    title: 'Test sensori',
    description: 'Rate e valori live di accelerometro e giroscopio',
    route: '/sensors',
    symbol: 'waveform.path.ecg',
  },
  {
    title: 'Debug live direzione',
    description: 'Frecce Sx/Dx e inclinazione in tempo reale, come le vede il motore',
    route: '/live-debug',
    symbol: 'arrow.left.arrow.right',
  },
];

export default function DebugScreen() {
  const theme = useTheme();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={16} accessibilityRole="button">
            <ThemedText type="small" themeColor="tint">
              Indietro
            </ThemedText>
          </Pressable>
          <View style={styles.titleRow}>
            <ThemedText type="subtitle" style={styles.title}>
              Debug
            </ThemedText>
            <AppSymbol name="ladybug" size={22} color={theme.textSecondary} />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Strumenti di sviluppo: non servono durante la sciata.
          </ThemedText>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {ENTRIES.map((entry) => (
            <Pressable
              key={entry.route}
              accessibilityRole="button"
              accessibilityLabel={entry.title}
              onPress={() => router.push(entry.route)}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <ThemedView type="backgroundElement" style={styles.entry}>
                <AppSymbol name={entry.symbol} size={20} color={theme.text} />
                <View style={styles.entryMain}>
                  <ThemedText type="smallBold" style={styles.entryTitle}>
                    {entry.title}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {entry.description}
                  </ThemedText>
                </View>
                <AppSymbol name="chevron.right" size={14} color={theme.textSecondary} />
              </ThemedView>
            </Pressable>
          ))}
        </ScrollView>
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
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  entry: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  entryMain: {
    flex: 1,
    gap: Spacing.half,
  },
  entryTitle: {
    fontSize: 15,
  },
  pressed: {
    opacity: 0.7,
  },
});
