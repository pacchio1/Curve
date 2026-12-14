# curve

App iOS (React Native + Expo) che stima la qualità del carving nello sci da discesa
partendo dai dati IMU di uno o due iPhone: tasca sul femore (standard) o fissati alle
tibie (configurazione avanzata a due telefoni).

- **Stack:** Expo SDK 58, React Native 0.88, TypeScript strict, Expo Router.
- **Nessun backend:** sessioni salvate in locale, export/import JSON.
- **Nessun dato inviato:** niente account, niente analytics (`EXPO_NO_TELEMETRY=1`).

> Le metriche e le soglie sono **sperimentali** e non validate su neve.
> Non usarle per decisioni di sicurezza.

## Sviluppo (host Linux, tutto in Docker)

```bash
docker compose build                      # toolchain: Node 22, JDK 17, Android SDK
docker compose run --rm dev node -v       # >= 22.13
docker compose run --rm dev npx tsc --noEmit
docker compose run --rm dev npx expo start --tunnel   # development build sull'iPhone
```

La development build va installata sull'iPhone (firma e install con `xcross`, Apple ID
gratuito): non basta Expo Go. Vedi `env.md` FASE 4.

## Build iOS

Le build girano solo su GitHub Actions (runner macOS), non su Linux:

- workflow: `.github/workflows/build-ios.yml`
- profilo `release`: build `Release` con bundle JS embedded, parte senza PC/Metro
- profilo `dev`: build `Debug` con `expo-dev-client`, carica da Metro
- artifact: `curve-unsigned-ipa-<profilo>`; la IPA `release` va anche in GitHub Releases

## Struttura

```
src/app/        route Expo Router (schermate)
src/engine/     motore metriche: TypeScript puro, testabile senza telefono
src/data/       storage NDJSON, parser CSV/JSON, export
src/sensors/    wrapper expo-sensors / location
config/         soglie di default (thresholds.json)
```

## Documenti di progetto

- `test.md` — specifica completa e piano a fasi
- `env.md` — setup ambiente host/CI/deploy
- `docs/ios-deploy.md` — firmare, installare e **rinnovare** l'app su iPhone ogni 7 giorni
  (senza Mac), con troubleshooting degli errori reali
- `docs/app-store.md` — come passare al **App Store** e TestFlight: account, firma di
  distribuzione, metadati, review e checklist
- `docs/background.md` — protocollo del test **schermo spento** (Fase 2) e come leggere
  rate/buchi per decidere tra B1 e modulo nativo
- `docs/import.md` — formati **CSV/JSON** accettati dall'import, unità e round-trip export
- `docs/report.md` — **report finale**: checklist dei criteri, decisioni, soglie, limiti,
  comandi quotidiani e prossimi passi
- `docs/two-phones.md` — modalità **due telefoni** (una gamba per telefono): registrazione
  con ruolo, unione delle sessioni e simmetria
