/**
 * Livello batteria in tempo reale (0-100, null se sconosciuto).
 * Usato durante la registrazione: la batteria al freddo e' un limite reale.
 */

import * as Battery from 'expo-battery';
import { useEffect, useState } from 'react';

export function useBatteryLevel(): number | null {
  const [level, setLevel] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    Battery.getBatteryLevelAsync()
      .then((value) => {
        if (!cancelled && value >= 0) {
          setLevel(Math.round(value * 100));
        }
      })
      .catch(() => {
        // Batteria non disponibile: nessun errore da mostrare.
      });

    const subscription = Battery.addBatteryLevelListener(({ batteryLevel }) => {
      if (batteryLevel >= 0) {
        setLevel(Math.round(batteryLevel * 100));
      }
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  return level;
}
