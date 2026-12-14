/**
 * GPS opzionale in background.
 *
 * Il task di posizione e' definito al top level (requisito di expo-task-manager)
 * e importato da `src/app/_layout.tsx`, cosi' esiste anche se l'app viene
 * riattivata dal sistema. Ogni fix viene scritto in append su `gps.ndjson`.
 *
 * Serve anche allo spike B1 della Fase 2: con UIBackgroundModes "location" e
 * permesso "Sempre" verifichiamo se il runtime JS resta vivo abbastanza da
 * continuare a ricevere i campioni di expo-sensors con lo schermo spento.
 */

import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { appendGpsLine } from '@/data/session-store';

export const GPS_TASK_NAME = 'curve-gps';

let activeGpsSessionId: string | null = null;

interface GpsTaskData {
  locations?: Location.LocationObject[];
}

TaskManager.defineTask<GpsTaskData>(GPS_TASK_NAME, async ({ data, error }) => {
  if (error || !data?.locations?.length) {
    return;
  }
  const sessionId = activeGpsSessionId;
  if (!sessionId) {
    return;
  }

  for (const location of data.locations) {
    const coords = location.coords;
    const line = JSON.stringify({
      t: location.timestamp,
      lat: Number(coords.latitude.toFixed(7)),
      lon: Number(coords.longitude.toFixed(7)),
      speed: coords.speed ?? null,
      alt: coords.altitude ?? null,
      heading: coords.heading ?? null,
      acc: coords.accuracy ?? null,
    });
    appendGpsLine(sessionId, line);
  }
});

export interface LocationPermissions {
  foreground: boolean;
  background: boolean;
  canAskAgain: boolean;
}

export async function getLocationPermissions(): Promise<LocationPermissions> {
  try {
    const foreground = await Location.getForegroundPermissionsAsync();
    const background = await Location.getBackgroundPermissionsAsync();
    return {
      foreground: foreground.granted,
      background: background.granted,
      canAskAgain: foreground.canAskAgain || background.canAskAgain,
    };
  } catch {
    return { foreground: false, background: false, canAskAgain: true };
  }
}

/**
 * Chiede prima "Durante l'uso" e poi "Sempre". Su iOS il secondo prompt
 * compare solo se il primo e' stato concesso; "Consenti una volta" fa fallire
 * silenziosamente la richiesta in background (vedi docs expo-location).
 */
export async function requestLocationPermissions(): Promise<LocationPermissions> {
  let foreground: Location.LocationPermissionResponse;
  try {
    foreground = await Location.requestForegroundPermissionsAsync();
  } catch {
    return { foreground: false, background: false, canAskAgain: false };
  }

  if (!foreground.granted) {
    return { foreground: false, background: false, canAskAgain: foreground.canAskAgain };
  }

  let background: Location.LocationPermissionResponse;
  try {
    background = await Location.requestBackgroundPermissionsAsync();
  } catch {
    return { foreground: true, background: false, canAskAgain: true };
  }

  return {
    foreground: true,
    background: background.granted,
    canAskAgain: background.canAskAgain,
  };
}

/** Avvia gli aggiornamenti di posizione in background per la sessione data. */
export async function startBackgroundGps(sessionId: string): Promise<boolean> {
  const permissions = await getLocationPermissions();
  if (!permissions.background) {
    return false;
  }

  activeGpsSessionId = sessionId;
  try {
    const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(GPS_TASK_NAME);
    if (alreadyRunning) {
      return true;
    }
    await Location.startLocationUpdatesAsync(GPS_TASK_NAME, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 1000,
      distanceInterval: 0,
      showsBackgroundLocationIndicator: true,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
    });
    return true;
  } catch (error) {
    console.warn('curve: GPS in background non avviato', error);
    activeGpsSessionId = null;
    return false;
  }
}

export async function stopBackgroundGps(): Promise<void> {
  activeGpsSessionId = null;
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(GPS_TASK_NAME);
    if (running) {
      await Location.stopLocationUpdatesAsync(GPS_TASK_NAME);
    }
  } catch (error) {
    console.warn('curve: stop GPS fallito', error);
  }
}
