import Constants from 'expo-constants';
import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

export default function HomeScreen() {
  const version = Constants.expoConfig?.version ?? '0.0.0';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.hero}>
          <ThemedText type="title">curve</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            versione {version}
          </ThemedText>
        </View>

        <Link href="/sensors" style={styles.link}>
          <ThemedView type="backgroundElement" style={styles.button}>
            <ThemedText type="smallBold">Test sensori</ThemedText>
          </ThemedView>
        </Link>

        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          Registrazione e metriche arrivano nelle prossime fasi.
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
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  link: {
    alignSelf: 'stretch',
  },
  button: {
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  note: {
    textAlign: 'center',
  },
});
