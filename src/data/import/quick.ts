import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import type { SessionDevice } from '@/data/session-types';

import { parseCurveExport, saveInputFromExport } from './json';
import { saveImportedSession } from './save';

export type QuickImportResult =
  | { status: 'ok'; id: string }
  | { status: 'canceled' }
  | { status: 'error'; message: string };

function deviceInfo(): SessionDevice {
  return {
    model: Device.modelName ?? null,
    osVersion: Device.osVersion ?? null,
    role: 'single',
  };
}

/**
 * Sceglie un file JSON esportato da curve e lo salva come sessione.
 * Usato per importare la registrazione dell'altra gamba senza passare dalla home.
 */
export async function importSessionFromPicker(): Promise<QuickImportResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
    type: ['application/json'],
  });
  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { status: 'canceled' };
  }
  const text = await new File(picked.assets[0].uri).text();
  const parsed = parseCurveExport(text);
  if (!parsed.ok) {
    return { status: 'error', message: parsed.error };
  }
  const appVersion = Constants.expoConfig?.version ?? '0.0.0';
  const saved = saveImportedSession(
    saveInputFromExport(parsed.data, appVersion, deviceInfo())
  );
  if (!saved) {
    return { status: 'error', message: 'Salvataggio non riuscito (spazio insufficiente?).' };
  }
  return { status: 'ok', id: saved.meta.id };
}
