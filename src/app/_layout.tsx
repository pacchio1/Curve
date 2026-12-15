import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

// Registra il task di posizione in background al top level: deve esistere
// anche quando il sistema riattiva l'app fuori dalla schermata di registrazione.
import '@/sensors/background-location';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      {/* Header nativo disattivato: su iOS 26+ e' translucido e sovrappone il
          contenuto. Ogni schermata disegna la propria intestazione con SafeAreaView. */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="sensors" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen
          name="record"
          options={{ animation: 'slide_from_right', gestureEnabled: false }}
        />
        <Stack.Screen name="session/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="import" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="debug" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="live-debug" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="merge/[id]" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </ThemeProvider>
  );
}
