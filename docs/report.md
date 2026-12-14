# Report finale

Stato al 14/12/2026. Il progetto è `curve` (Expo SDK 58, React Native 0.88),
installato e provato su iPhone 15 Pro con iOS 27.2.1.

> Le metriche e le soglie sono **sperimentali** e non validate sulla neve.

## 1. Checklist dei criteri di accettazione (test.md §13)

| # | Criterio | Esito | Evidenza |
|---|---|---|---|
| 1 | `docker run --rm hello-world` OK; `idevice_id -l` stampa un UDID | **OK** | Fase 0; UDID letto da `usbmuxd` |
| 2 | `docker compose run --rm dev node -v` ≥ 22.13; `java -version` OK | **OK** | Node 22, JDK 17 nel container |
| 3 | `expo config` → SDK 58, bundle `com.pacchio1.curve` | **OK** | `app.json`, `package.json` |
| 4 | Spike foreground ≥ 90 Hz; background riuscito | **OK** | 100 Hz in foreground; background B1: 5 min, 100 Hz, 0 buchi (docs/background.md) |
| 5 | `npm test` verde; import CSV reale senza crash | **OK** | 63 test / 9 suite; import reale dei CSV di una sessione 100 Hz |
| 6 | Repo pubblica, Actions verde, IPA > 1 MB su release | **OK** | `pacchio1/Curve`, run verdi, IPA ~19 MB |
| 7 | Dev build installata via `xcross` su iOS 26/27 | **OK** | `xcross install`, app avviata su iOS 27.2.1 |
| 8 | Release build senza Metro/PC, anche in modalità aereo | **OK** | bundle JS embedded; sessione da 29,7 s a 100 Hz, 0 buchi in modalità aereo |
| 9 | Report finale | **OK** | questo documento |

## 2. Decisioni prese

| Tema | Decisione |
|---|---|
| Runner | GitHub Actions `xcode-27`, workflow `.github/workflows/build-ios.yml`; retry su pod e su build (timeout scan moduli Expo) |
| SDK | Expo SDK 58 + React Native 0.88, Expo Router |
| Firma | `xcross` 2.3.0 con Apple ID gratuito; App ID `XCR-S2PR4QG8UP.com.pacchio1.curve`; rinnovo ogni 7 giorni con lo stesso `xcross install` |
| Background | **B1**: task di posizione (`expo-location` + `expo-task-manager`) con permesso “Sempre” tengono vivo il runtime JS; `expo-sensors` continua a 100 Hz a schermo spento. Nessun modulo nativo CoreMotion |
| Storage | NDJSON in append (recupero da crash) + `meta.json` versionato; niente backend |
| GPS | solo per velocità/raggio/dislivello; a ~0,3 Hz (iOS raggruppa i fix) |
| Due telefoni | rimandato alla v2 (export/import JSON offline, niente merge) |

Dettagli di deploy in `docs/ios-deploy.md`, App Store in `docs/app-store.md`,
background in `docs/background.md`.

## 3. Soglie usate

Da `src/engine/thresholds.ts` (copiate in `config/thresholds.json`,
incluse in ogni export JSON con `calibrated: false`):

| Soglia | Valore | Nota |
|---|---|---|
| `slipMaxDeg` | 10° | sopra, la curva non è “carve” |
| `vibrationMaxG2` | 0,05 g² | potenza 20–45 Hz |
| `minTurnDurationS` | 0,8 s | |
| `yawEnterRadS` / `yawExitRadS` | 0,35 / 0,12 rad/s | isteresi |
| `minTurnAngleDeg` | 45° | alzata da 15° dopo i test a piedi (era troppo permissiva) |
| `mergeGapS` | 0,5 s | |
| `minSpeedMps` | 3 m/s | sotto, niente raggio |

**Non validate sulla neve.** Su una camminata di 49 s con ~10 cambi di direzione
la segmentazione trova 14 curve a 45° (24 a 15°): il passo genera oscillazioni di
yaw simili a curve. Con il telefono fissato allo sci e la neve il segnale sarà
diverso: servono dati reali.

## 4. Limiti noti

- **Femore ≠ sci**: edge angle e carico sono stime dell'inclinazione/carico della
  coscia (tasca sul femore), non dello sci.
- **Niente pressione plantare**: il carving si deduce da slip e vibrazione.
- **GPS lento e rumoroso**: ~0,3 Hz, raggio affidabile solo a velocità > 3 m/s;
  senza GPS raggio e slip-GPS non sono disponibili.
- **Atteggiamento senza magnetometro**: lo yaw deriva nel tempo (Madgwick con
  sola gravità); l'heading è arbitrario senza calibrazione di montaggio.
- **Vibrazione**: a 100 Hz il Nyquist è 50 Hz; sopra non si misura.
- **Rate iOS**: dipende dal background mode attivo (B1); senza permesso
  “Sempre” i campioni arrivano a raffiche (~16 Hz nel primo test sbagliato).
- **Soglie non validate**; calibrazione di montaggio prevista in Fase 5/neve.
- **Firma gratuita**: l'app scade dopo 7 giorni (rinnovo rapido, non automatico).

## 5. Comandi quotidiani

```bash
# Sviluppo
docker compose run --rm dev npx tsc --noEmit
docker compose run --rm dev npx expo lint
docker compose run --rm dev npm test

# Build (solo su GitHub Actions)
git push origin main && gh run watch --exit-status

# Scarica e installa la release sull'iPhone (senza Mac, senza Metro)
mkdir -p ~/curve-builds/<tag> && cd ~/curve-builds/<tag>
gh release download build-<tag> -R pacchio1/Curve --pattern '*.ipa' --clobber
xcross install ~/curve-builds/<tag>/curve-unsigned-release.ipa --no-launch

# Rinnova la firma (dopo 7 giorni, stessa app aperta dal PC)
xcross install ~/curve-builds/<tag>/curve-unsigned-release.ipa --no-launch

# Avvio da terminale
pymobiledevice3 developer dvt launch XCR-S2PR4QG8UP.com.pacchio1.curve

# Copiare i file di sessione dal telefono
pymobiledevice3 apps afc XCR-S2PR4QG8UP.com.pacchio1.curve
#   poi: pull /Documents/sessions /tmp/sessions
```

## 6. Prossimi passi

1. **Neve + video**: ripetere la registrazione sulla neve con un video per
   contare le curve; poi ricalibrare le soglie sulle distribuzioni reali.
2. **Calibrazione di montaggio** (Fase 5): 30 s fermo con sci piatto, 3
   scivolate dritte, 5 carve, 5 skid; salvare il quaternione di montaggio in
   `meta.json` (`calibration` è già nello schema).
3. **Simmetria** Sx/Dx dalle distribuzioni delle metriche.
4. **Merge a due telefoni** (v2): una sessione per gamba, export JSON,
   allineamento con marker di sync, merge offline.
5. **App Store**: serve il Developer Program a pagamento (docs/app-store.md).
