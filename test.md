# PROMPT — App "curve": misura del carving da IMU di due iPhone

**Come si usa.** Apri l'agente nella root del repo, incolla questo file e allega:
`env.md`, `Dockerfile`, `docker-compose.yml`, `build-ios.yml`.
`env.md` è la specifica **autorevole dell'ambiente**: leggilo per intero prima di iniziare.
Compila solo la tabella PARAMETRI; il resto è già deciso.

**Regola d'oro.** Non inventare numeri, versioni o fatti. Se un dato manca o un comando
fallisce 3 volte, fermati, spiega e chiedi. Ogni azione fisica sull'iPhone richiede
conferma esplicita. Non dichiarare "fatto" ciò che non è stato verificato con un comando
o con un test.

---

## 1. RUOLO

Agisci come un piccolo team: **mobile engineer** (React Native/Expo, TypeScript, CI iOS)
+ **sport scientist** (IMU, cinematica dello sci). Prendi le decisioni tecniche ragionevoli
e documentale nel report finale; chiedi solo per i dati critici e per le azioni fisiche.
Il codice delle metriche deve essere **TypeScript puro, testabile senza telefono**.

## 2. OBIETTIVO

Costruire **curve**, app iOS (React Native + Expo) che stima la qualità del carving nello
sci da discesa a partire dai dati IMU di uno o due iPhone (tasca sul femore; configurazione avanzata: uno per tibia), e montare la
catena che la porta sull'iPhone senza Mac e senza Apple Developer Program:

1. ambiente host + Docker + toolchain come da `env.md`;
2. app Expo SDK 58 con acquisizione live e import CSV;
3. motore metriche in TypeScript con test su segnali sintetici;
4. build IPA senza firma su GitHub Actions (runner macOS, repo pubblica);
5. install e firma con **xcross** e Apple ID gratuito (niente Mac, niente AltStore);
6. verifica end-to-end e report con limiti e comandi quotidiani.

### Definizione di "fatto"

- `docker compose run --rm dev node -v` → Node ≥ 22.13.
- `npx expo config --type public` mostra SDK 58, `name=curve`, `ios.bundleIdentifier` impostato.
- Spike sensori: rate effettivo ≥ 90 Hz in foreground per 60 s **e** una prova di
  registrazione in background (schermo spento) riuscita, o con modulo nativo o con
  Sensor Logger + import CSV. La scelta è documentata.
- `npm test` verde con test sintetici del motore (curve, skid, edge change, carico,
  vibrazione, buchi/rumore, L/R).
- Import di un CSV reale (phyphox o Sensor Logger) produce una sessione con metriche
  non-NaN e plausibili.
- Run Actions verde, artifact IPA > 1 MB, IPA pubblicata su release.
- App installata e avviata su iPhone iOS 26/27; log visibile con `idevicesyslog`.
- **Build release** (senza `expo-dev-client`, bundle JS embedded) avviata **senza PC/Metro**,
  anche in modalità aereo: è quella che si usa in montagna.
- Report finale con checklist OK/FAIL, decisioni, soglie usate, limiti e prossimi passi.

## 3. PARAMETRI

| Parametro | Valore | Note |
|---|---|---|
| `NOME_APP` | `curve` | minuscolo, senza spazi; cartella progetto, repo, scheme Xcode |
| `REPO_GITHUB` | `pacchio1/Curve` | repo **pubblica già esistente**; l'app vive nella root, accanto a `test.md`/`env.md` |
| `BUNDLE_ID` | `com.pacchio1.curve` | impostarlo in `app.json` **prima** del prebuild |
| `SCHEME` | `curve` | verificare con `xcodebuild -list`, non assumere |
| `HOST` | CachyOS (principale) + Bluefin (portatile) | rilevare sempre distro/arch in Fase 0 |
| `IPHONE` | iPhone 15 Pro, iOS 27.2.1 | verificato in Fase 0 (`iPhone16,1`, build `24B156`); confermare il secondo telefono |
| `STACK` | Expo SDK 58, RN 0.88, TypeScript strict | default template SDK 58 |
| `LINGUA_UI` | italiano, minimale | termini tecnici in inglese dove utili |
| `METRICHE_MVP` | tutte tranne simmetria/2 telefoni | simmetria e merge 2 phone in v2 |
| `ACQUISIZIONE` | live foreground + import CSV | background obbligatorio: vedere Fase 2 |
| `MERGE_2_PHONE` | export/import JSON offline | nessun backend |
| `FIRMA_IOS` | **xcross 2.3** + Apple ID gratuito | AltServer/AltStore non funzionano più (anisette bloccata, `-36607`); vedere 4.4 |
| `BUILD_FINALE` | release senza `expo-dev-client` | bundle JS embedded, funziona senza Metro/PC |
| `VALIDAZIONE` | solo casa + sintetica | niente neve/video nell'MVP |
| `SOGLIE` | configurabili, default non validati | nessuna soglia è "scientifica" finché non tarata |

## 4. AMBIENTE — `env.md` è la fonte autorevole

Esegui le fasi di `env.md` per host, Docker, CI e deploy, con le deviazioni seguenti
(validate il **2026-12-13**; se `env.md` e questa sezione divergono, vale questa sezione
e la divergenza va riportata nel report).

### 4.1 Host: CachyOS (Arch) + Bluefin (Fedora atomic)

- **Rileva prima di agire**: `cat /etc/os-release`, `uname -m`, `command -v pacman rpm-ostree brew docker podman`.
- **CachyOS/Arch**: `pacman`/`yay`. Docker + `docker-compose` + `usbmuxd` +
  `libimobiledevice`; se un pacchetto non è nei repo ufficiali, usare AUR o `brew`, non forzare.
- **Bluefin**: sistema immutabile (Universal Blue/Fedora atomic). Preferire `brew` per i CLI
  e i container per la toolchain; evitare `rpm-ostree install` se non necessario. Eccezione:
  se `usbmuxd` da brew non parte come servizio/udev, usa `rpm-ostree install usbmuxd` + riavvio. Docker o
  Podman: verificare quale c'è e usare il comando corrispondente.
- **Debian/Ubuntu** (se mai incontrato): apt, come in `env.md`.
- `gh` può essere già installato ma **non autenticato**: `gh auth status`, poi `gh auth login`.
- `usbmuxd` deve girare; `idevice_id -l` deve stampare l'UDID. Se `libimobiledevice` c'è
  ma `idevice_id` fallisce, il problema è quasi sempre `usbmuxd`, non l'iPhone.
- Non installare Node/JDK/SDK sull'host: usa il container. Se sono già presenti (es.
  Node 24 e Java 25 da Homebrew), **non usarli** per il progetto e non disinstallarli.

### 4.2 Toolchain: Expo SDK 58 (non il default del CLI)

- SDK 58 è l'ultima stabile (15/10/2026, RN 0.88, iOS 27). Richiede **Node ≥ 22.13**
  (o 24.3+/26+); l'immagine `node:22-bookworm` va bene, verifica `node -v` nel container.
- `npx create-expo-app@latest` di default crea ancora **SDK 57**: usa
  `--template default@sdk-58` e verifica `package.json` (`"expo": "~58.x"`).
- Imposta in `app.json` prima del prebuild: `name`, `slug`, `scheme`,
  `ios.bundleIdentifier`, `android.package`, `ios.supportsTablet` (false), e le stringhe
  permessi (`NSMotionUsageDescription`, location se usata).
- La build iOS richiede un **development build** (`expo-dev-client`), non Expo Go, perché
  l'app deve includere il modulo di background e le capability native.

### 4.3 CI: Xcode 27, non `macos-15`

- **Nessuno dei runner "vecchi" ha l'SDK iOS 27**: `macos-15` arriva a Xcode 26.3
  (SDK iOS 26.2) e `macos-26` a Xcode 26.6 (SDK iOS 26.x). SDK 58 è costruito per
  iOS 27, quindi l'unico runner gratuito corretto è **`xcode-27`** (arm64, Xcode 27.x +
  SDK iOS 27.x): usa quello.
- **Logga sempre** `xcodebuild -version` e `xcrun --sdk iphoneos --show-sdk-version`:
  su `xcode-27` devono essere 27.x. Se lo SDK è 26.x, il runner è sbagliato.
- Se `xcode-27` non fosse disponibile per il repo: fermati e proponi all'utente i due
  fallback **documentati** — `macos-26` con Xcode 26 (build contro SDK iOS 26, accettando
  di non avere i comportamenti iOS 27) oppure SDK 57 + `macos-15`. Nessun downgrade silenzioso.
- Aggiorna le action: `actions/checkout@v7`, `actions/setup-node@v7`,
  `actions/upload-artifact@v7` (le v4 sono vecchie).
- Il workflow deve scoprire il workspace e lo scheme, non assumerli:
  `xcodebuild -list -workspace ios/*.xcworkspace`, poi usa lo scheme trovato.
  **Trappola:** dopo `pod install` la lista include anche gli scheme delle pod (`boost`,
  `DoubleConversion`, …) e il primo in ordine alfabetico non è l'app. Filtra lo scheme
  uguale al nome del `.xcodeproj`; se sbagli, `xcodebuild` "riesce" ma non produce nessuna
  `.app` e il packaging fallisce.
- Pacchettizza cercando l'app prodotta nella cartella della configurazione scelta
  (`build/Build/Products/{Debug,Release}-iphoneos/*.app`), non fidarti del nome `NOME_APP.app`.
- Prevedi due profili: **dev** = build `Debug` con `expo-dev-client` che carica da Metro;
  **release** = build `Release` senza `expo-dev-client`, con bundle JS embedded. Usa
  `workflow_dispatch` per scegliere il profilo; pubblica su release **solo** la IPA
  `release`. Attenzione: una build `Debug` senza Metro non parte — è normale, serve solo
  al loop di sviluppo; quella che va in montagna è la `Release`.

### 4.4 Firma e install: xcross (AltServer non funziona più)

> **Verificato il 2026-12-13.** `AltServer-Linux` **non è più utilizzabile**: dopo aver
> scaricato l'anisette fallisce con `-36607 Unable to sign you in to your Apple Account`
> prima ancora di valutare la password. Causa: da ottobre 2026 Apple rifiuta le identità
> generate dai server `anisette-v3`/ADI Android con `-80045` (Dadoum/anisette-v3-server#61).
> Cambiare endpoint (provato `ani.sidestore.io` e `mac-ani.jkcoxson.com`) non basta.

Percorso che funziona, **tutto da Linux, senza Mac** — `xcross` (github.com/arxdeus/xcross,
AGPL, ~220★, attivo):

```bash
# 1. binario (niente sudo se installi in ~/.local/bin)
curl -fsSL https://raw.githubusercontent.com/arxdeus/xcross/main/install.sh \
  | INSTALL_DIR="$HOME/.local/bin" sh
# 2. pymobiledevice3 su Python >= 3.13
python3.14 -m venv ~/.local/share/pymd3 && ~/.local/share/pymd3/bin/pip install pymobiledevice3
ln -sf ~/.local/share/pymd3/bin/pymobiledevice3 ~/.local/bin/pymobiledevice3
# 3. login Apple ID (password + codice 2FA)
xcross auth --apple-id <email>
# 4. firma e installa
xcross install curve-unsigned-release.ipa --no-launch
```

- **App ID**: al primo install xcross registra un App ID **prefissato**
  (`XCR-XXXX.com.pacchio1.curve`) per non collidere con altri team. Per tenere l'id esatto:
  `XCROSS_BUNDLE_ID=original xcross install ...`.
- **Modalità sviluppatore**: obbligatoria (certificato di sviluppo) → Impostazioni →
  Privacy e sicurezza → Modalità sviluppatore → ON → riavvio. Poi autorizza il certificato
  in Impostazioni → Generali → VPN e gestione dispositivi.
- **Scadenza 7 giorni** (account gratuito): si ri-installa con lo stesso comando, senza
  reinserire la password; la sessione sta in `~/.config/xcross/grandslam-session.json`.
- **Anisette**: `xcross` usa di default `https://mac-ani.jkcoxson.com` (può essere
  sostituito con `--anisette-url` o `XCROSS_ANISETTE_URL`); per non dipendere da terzi si
  può self-hostare `SideStore/omnisette-server`. Credenziali e password vanno solo ad Apple.
- **Build dev**: stesso comando sull'IPA `dev` (`curve-unsigned-dev.ipa`), che carica il
  bundle da Metro; per il loop di sviluppo non serve rifare la release a ogni modifica.

**Rinnovo e troubleshooting**: procedura completa in [`docs/ios-deploy.md`](docs/ios-deploy.md)
(cadenza 7 giorni, errori reali, cosa dire all'utente). Per la distribuzione pubblica
(App Store, TestFlight, firma di distribuzione) vedere [`docs/app-store.md`](docs/app-store.md).

### 4.5 Fatti verificati su questo host (2026-12-13)

Comandi usati: `/etc/os-release`, `uname -m`, `docker info`, `docker compose version`,
`gh auth status`, `idevice_id -l`, `idevicepair validate`, `ideviceinfo -k`.

- **CachyOS** (`ID=cachyos`, `ID_LIKE=arch`), `x86_64`.
- Docker **29.5.3** (server 29.10.1) attivo, `docker run --rm hello-world` OK,
  `docker compose` **5.8.1**; utente `mark` già nel gruppo `docker`.
- `gh` **autenticato** come `pacchio1` (scopes `repo`, `workflow`); `gh auth status` OK.
- `libimobiledevice 1.4.0` + **`usbmuxd 1.1.1` installato e attivo** (`systemctl is-active
  usbmuxd` → active, socket `/var/run/usbmuxd` in ascolto).
- **iPhone collegato e fidato**: `iPhone 15 Pro` (`iPhone16,1`), **iOS 27.2.1** (`24B156`),
  `idevicepair validate` → SUCCESS, `idevice_id -l` stampa l'UDID.
  L'UDID serve solo a runtime: **non scriverlo nel repo pubblico**.
- **Prima build CI verde** su `xcode-27`: IPA `curve-unsigned-release.ipa` da **19 MB**,
  firmata con `DTSDKName=iphoneos27.1`, `main.jsbundle` embedded, `MinimumOSVersion=16.4`,
  bundle id `com.pacchio1.curve`. Nessuna `_CodeSignature` (atteso: la firma la mette xcross).
- **Primo install riuscito** con `xcross install` (App ID prefissato
  `XCR-S2PR4QG8UP.com.pacchio1.curve`, firma `Apple Development`), certificato autorizzato,
  Modalità sviluppatore attiva: l'app parte su iOS 27.2.1.
- Node **24.22.3** e Java **25** già presenti (Homebrew): non usarli per il progetto,
  non disinstallarli.
- **Bluefin** (portatile): non ancora ispezionato. In Fase 0 rilevare distro, package
  manager, Docker/Podman e stato di `gh`; non copiare i fatti del PC CachyOS.

Se il prompt gira su un altro host, riesegui i comandi e aggiorna questa sezione nel report.

### 4.6 UI: niente header nativo, SafeAreaView per schermata

Su iOS 26/27 l'header di `react-native-screens` è **translucido** e disegnato **sopra**
il contenuto: con `headerShown: true` la schermata parte sotto la status bar, il titolo si
sovrappone al pulsante indietro e il primo elemento della lista finisce sotto l'header
(verificato sul primo install: schermata «Test sensori» rotta). Regole per questo progetto:

- `Stack screenOptions={{ headerShown: false }}` e intestazione disegnata dentro la schermata.
- Ogni schermata: `<SafeAreaView edges={['top','bottom']}>` da `react-native-safe-area-context`,
  poi `paddingHorizontal: Spacing.four` e `gap: Spacing.three`.
- Navigazione: `router.push('/sensors')` su un `Pressable`; **non** `<Link>` con un `View`
  figlio (il `Link` non stira i figli e il bottone collassa).
- Pulsanti primari: `height: 52`, `borderRadius: 16`, `backgroundColor: theme.tint`
  (nuovo colore in `src/constants/theme.ts`), testo bianco.
- Testo con `type` del template (`title`, `subtitle`, `smallBold`) e `themeColor`
  (`textSecondary`, `tint`); niente colori hardcoded tranne il bianco sui pulsanti.

## 5. CONTESTO, METRICHE E CORREZIONI

### 5.1 Cosa è replicabile con due telefoni

Carv usa IMU + pedana di pressione. Con i telefoni possiamo replicare la parte
**cinematica** (edge angle, edge change, slip, raggio, tempi, vibrazioni, carico come
proxy), **non** la pressione plantare né l'equilibrio fine avanti/dietro e interno/esterno
del piede. Non presentare il carico dei telefoni come "pressione sullo sci": è un proxy
della gamba.

Il riferimento scientifico esiste (classificazione carve/skid da IMU, edge angle,
segmentazione curve via giroscopio). Cita le fonti nel report, ma non copiare metriche
proprietarie di Carv e non spacciare soglie inventate per validate.

### 5.2 Frame, preprocessing, calibrazione

- **Frame**: telefono (accel/gyro) → mondo tramite filtro di atteggiamento (Madgwick o
  complementare, puro TypeScript). Salva il quaternione o la matrice di rotazione.
- **Montaggio**: telefono in tasca sul femore (standard) o fissato alla tibia (avanzato, due telefoni), orientamento sconosciuto. Calibra:
  verticale dalla gravità; avanti dello sci da 3 s di scivolata dritta (o dal GPS se
  disponibile); matrice per gamba destra/sinistra. Se la calibrazione manca, usa un
  default e marca la sessione `calibrationConfidence: "low"`.
- **Tempo**: usa i timestamp del sensore (monotonici); salva anche `tWall` e
  `tMonotonic`. Ricampiona a passo uniforme (100 Hz) e conserva i buchi.
- **Filtri**: passa-basso 15–20 Hz per l'atteggiamento; passa-alto 20 Hz per la vibrazione.
- **Unità**: esplicite nel JSON (`m/s²` per accel, `rad/s` per gyro, `deg` per output).
  Accetta in import sia `g` sia `m/s²` e converti.
- **Gap**: se mancano campioni, interpola solo per la visualizzazione; per le metriche
  scarta le finestre con gap > 10% o marcale come `quality: "low"`.

### 5.3 Segmentazione curve

- Yaw rate **verticale nel mondo** `ω_n` (giroscopio ruotato nel frame mondo).
- Zero crossing con isteresi (±10°/s), durata minima 1.5 s, escursione minima 20°;
  unisci frammenti separati da < 0.5 s; scarta i primi/ultimi 2 s e le fermate
  (velocità < 2 m/s se disponibile).
- Etichetta `side: "L" | "R"` dal segno di `ω_n`. Salva inizio/fine, durata, peak edge.

### 5.4 Metriche MVP

| Metrica | Calcolo | Output | Limite / nota |
|---|---|---|---|
| **Edge angle** | rollio dello sci attorno all'asse longitudinale, dal rollio della gamba, meno lo zero di calibrazione; correggi con la pendenza se stimabile | serie temporale, picco per curva, tempo al picco, `early/late` | la gamba non è lo sci: è una stima; lo zero su pista piana assorbe la pendenza |
| **Edge change** | zero crossing di `ω_n`; qualità = roll rate al crossing e durata della transizione | durata, roll rate, smoothness | richiede buona stima dell'atteggiamento |
| **Slip angle** | angolo tra heading dello sci e direzione del moto. Stima IMU: togli la gravità, prendi la componente orizzontale `a_c`; in carve stazionario la velocità è ⟂ ad `a_c`, quindi `slip ≈ 90° − angle(heading, a_c)`. Con GPS: `slip = angle(heading, course over ground)` se v > 3 m/s | deg per curva, % tempo sotto soglia | l'accelerazione tangenziale (frenata) sporca la stima IMU; il GPS è rumoroso a bassa velocità; usa il GPS per validare, non per l'MVP live |
| **Raggio** | `r = v / ω_n` (ω in rad/s) alla massima inclinazione; alternativa `r = v² / abs(a_c)` | mediana, IQR, variabilità | serve la velocità GPS; senza GPS marca "non disponibile", non inventare |
| **Carico G** | `G_total = abs(f) / 9.81`; `G_normal = abs(f·n̂) / 9.81` con `n̂` normale alla pista stimata | picco all'apice, minimo alla transizione, rapporto | è la gamba, non lo sci; la normale alla pista è stimata |
| **Vibrazione / skid** | RMS dell'accelerometro passa-alto 20–45 Hz in finestre 0.5 s | RMS per curva, indice di skid | a 100 Hz il Nyquist è 50 Hz: sopra non misuri; serve montaggio rigido |
| **Carving %** | frazione del tempo di curva con `slip ≤ θ_slip` e `vibrazione ≤ θ_vib` | % per curva e per sessione | dipende dalle soglie: rendile esplicite e configurabili |
| **Simmetria (v2)** | confronto distribuzioni L vs R e, con 2 telefoni, carico esterno/interno | medie, differenze | fuori dall'MVP, ma il data model deve già avere `side` e `deviceRole` |

Dati di contorno utili: numero curve, velocità media/max, dislivello (barometro/GPS),
durata, rate effettivo, buchi, batteria.

### 5.5 Soglie e calibrazione

- Soglie in `config/thresholds.json` (es. `slipMaxDeg`, `vibrationMaxG`,
  `minTurnDurationS`, `yawHysteresisDegS`, `minSpeedMps`). Valori iniziali plausibili,
  **non validati**: scrivilo nell'UI e nel report.
- Procedura di calibrazione (quando ci sarà la neve, non blocca l'MVP): 30 s fermo con
  sci piatto, 3 scivolate dritte, 5 curve carve, 5 skid; salva le distribuzioni e proponi
  le soglie. Nell'MVP: default + `thresholdsCalibrated: false`.
- Correzione importante: **non** usare `slip = heading − direzione forza` senza il 90°;
  è sbagliata di un quadrante. E non usare la forza totale come "centripeta" senza togliere
  la gravità.

## 6. SPECIFICA FUNZIONALE MVP

### Schermate (italiano, minimali)

1. **Home**: elenco sessioni, pulsante "Nuova sessione", stato permessi.
2. **Registra**: calibrazione, countdown, rate Hz live, campioni, batteria, tempo,
   avviso se rate < 80 Hz o buchi > 5%; stop e salvataggio.
3. **Importa**: file picker CSV/JSON, preset phyphox/Sensor Logger, mappatura colonne,
   anteprima prime righe, validazione unità.
4. **Sessione**: riepilogo (curve, carving %, slip medio, picco edge, raggio, carico,
   vibrazione), grafico, elenco curve con side e qualità.
5. **Impostazioni**: soglie, unità, rate target, sorgente, export, info limiti.

### Requisiti

- **Live foreground** con `expo-sensors` (accel + gyro, `setUpdateInterval(10)`),
  GPS opzionale (`expo-location`), barometro opzionale.
- **Background obbligatorio**: vedi Fase 2. `expo-sensors` da solo non registra in
  background: non fingere che lo faccia. Se il modulo nativo non è pronto, la sessione
  in background si fa con Sensor Logger e si importa il CSV; l'app deve supportarlo.
- **Due varianti**: **development build** = build `Debug` con `expo-dev-client` che carica
  da Metro, per il loop di sviluppo; **release build** = build `Release` senza
  `expo-dev-client`, con bundle JS embedded, per l'uso reale e per l'accettazione finale
  (deve funzionare senza PC né Metro, anche in modalità aereo). Non consegnare come finale
  una development build che chiede il server.
- **Registrazione robusta**: scrivi NDJSON ogni 5 s (crash recovery), niente sessione
  persa se l'app viene chiusa; riprendi o scarta con conferma.
- **Import**: accetta CSV con header variabili; non crashare su righe malformate;
  mostra riga/colonna dell'errore; converti `g`/`m/s²`.
- **Export**: JSON della sessione (schema versionato) + CSV delle curve; share sheet.
- **Privacy**: tutto locale, nessun account, nessun upload, nessuna analytics;
  `EXPO_NO_TELEMETRY=1`. La posizione è opzionale e disattivabile.
- **Nessun backend**, nessuna mappa, nessun login.

### Non-obiettivi MVP

- Simmetria L/R e merge dei due telefoni (v2, ma schema pronto).
- Feedback audio in tempo reale.
- Pressione plantare, equilibrio fine del piede.
- Validazione scientifica su neve.

## 7. ARCHITETTURA E DATA MODEL

### Moduli

```
src/
  app/               # route Expo Router (index, sensors, sessioni, import, impostazioni)
  engine/            # TypeScript puro: nessun import react-native/expo
    types.ts
    filters.ts       # ricampionamento, passa-basso/alto, gap
    attitude.ts      # Madgwick/complementare, quaternioni
    calibration.ts   # gravità, heading, matrice telefono→sci, L/R
    segmentation.ts  # yaw rate, zero crossing, curve L/R
    metrics/         # edgeAngle, edgeChange, slip, radius, load, vibration, carving
    thresholds.ts
    merge.ts         # v2: due sessioni, marker di sync
  sensors/           # wrapper expo-sensors, GPS, barometro; modulo nativo opzionale
  data/              # NDJSON, indice sessioni, parser CSV, export
  components/        # componenti condivisi (dal template)
  config/            # thresholds.json, preset import
__tests__/           # test sintetici del motore
```

Mantieni la struttura del template (Expo Router in `src/app/`): crea `src/engine`,
`src/data`, `src/sensors`, `src/config` e importali dalle route; usa `src/components/`
e `src/hooks/` per il resto, senza ristrutturare il template.

Regola di dipendenza: `engine/` non importa nulla di React Native/Expo e gira in Node
sotto Jest (`jest-expo` come devDependency). Se ti serve una libreria in più
(es. `react-native-svg` per i grafici), motivala nel report; niente dipendenze non necessarie.

### Schema sessione (versionato)

```json
{
  "schemaVersion": 1,
  "id": "uuid",
  "appVersion": "0.1.0",
  "source": "live | csv | sensorlogger | phyphox",
  "device": { "id": "uuid", "model": "iPhone…", "ios": "26.x", "role": "L | R | single" },
  "startedAt": "ISO-8601",
  "endedAt": "ISO-8601",
  "sampleRateHz": 100,
  "calibration": {
    "gravity": [0, 0, -9.81],
    "heading": [0, 1, 0],
    "zeroEdgeDeg": 0,
    "confidence": "high | low",
    "thresholdsCalibrated": false
  },
  "syncMarkers": [ { "t": 12345, "note": "colpo 1" } ],
  "samples": "raw/<id>.ndjson",
  "turns": [
    {
      "index": 1, "side": "L",
      "tStart": 12.3, "tEnd": 17.8, "durationS": 5.5,
      "edgeAnglePeakDeg": 48.2, "edgeAngleRateDegS": 120.0,
      "slipAngleDeg": 4.1, "radiusM": 14.8,
      "loadPeakG": 1.9, "loadMinG": 0.4,
      "vibrationRmsG": 0.08, "carvingPct": 82,
      "quality": "high | low"
    }
  ],
  "summary": {
    "turns": 12, "carvingPct": 74, "slipMeanDeg": 5.2,
    "edgePeakMeanDeg": 46.1, "radiusMedianM": 15.3,
    "vibrationMeanG": 0.09, "effectiveRateHz": 98.7, "gapsPct": 0.4
  }
}
```

Salva i campioni grezzi in NDJSON (una riga per campione) e l'indice/metadati in JSON:
con 100 Hz × 10 min sono 60k campioni, gestibili, ma non tenere tutto in memoria.

## 8. PIANO A FASI

### Fase 0 — Host, Docker, USB (da `env.md` Fase 0)

1. Rileva distro/arch e adatta i comandi (Arch/Bluefin/Debian).
2. Docker: verifica/installa, gruppo `docker`, `docker run --rm hello-world`.
3. `usbmuxd` + `libimobiledevice` (e `gh`, `jq`); `gh auth status`.
4. **Azione fisica**: collega l'iPhone, tocca «Affida», verifica `idevice_id -l` → UDID.

**Verifica**: hello-world OK; `idevice_id -l` stampa un UDID; `gh auth status` OK.
**Se manca l'iPhone**: fermati e chiedi; non proseguire con la CI come se fosse tutto pronto.

### Fase 1 — Scaffold + catena di consegna (da `env.md` Fasi 1, 3, 4)

Obiettivo: arrivare **subito** a un'IPA installata, prima di scrivere le metriche.

1. Scaffold: `npx create-expo-app@latest curve --template default@sdk-58` dentro Docker,
   poi copia il contenuto nella root del repo (il repo esiste già e contiene i documenti).
2. Configura `app.json` (nome, slug, scheme, `ios.bundleIdentifier`/`android.package`,
   plugin `expo-sensors` e `expo-location` con le stringhe permessi).
3. Schermata minima: titolo "curve", versione, pulsante "Test sensori" con disponibilità
   dei sensori e rate misurato; aggiungi `expo-dev-client` per la development build.
4. `Dockerfile` e `docker-compose.yml` come da `env.md`; `docker compose build`;
   verifica `docker compose run --rm dev node -v` ≥ 22.13, `java -version`,
   `sdkmanager --list_installed`. Non usare `sh -l`: ricarica `/etc/profile` e perde il
   `PATH` dell'Android SDK.
5. CI: crea `.github/workflows/build-ios.yml` dal riferimento (runner `xcode-27`, action
   v7, due profili, scoperta scheme/app); `.gitignore` dal template; commit.
6. **Checkpoint**: chiedi conferma prima di pushare (la repo è pubblica).
7. `git push origin main` (il remote esiste già); `gh run watch`; correggi fino a run
   verde; verifica artifact e release. **Non** usare `gh repo create`: la repo esiste.
8. **Checkpoint + azione fisica**: firma e installa con `xcross` (vedi 4.4), attiva
   Modalità sviluppatore, avvia l'app e verifica il collegamento a Metro. Controlla
   `idevicesyslog | grep -i curve`.
9. **Prova anche la release**: IPA senza `expo-dev-client`, installala e avviala con
   Metro spento (o modalità aereo). Se chiede il server, il bundle non è embedded:
   correggi il workflow prima di proseguire.

**Verifica**: dev build collegata a Metro; release build avviata senza Metro; IPA > 1 MB;
release pubblica.

### Fase 2 — Spike sensori e background (timebox: 1 giorno)

1. **Foreground**: registra 60 s accel+gyro a 10 ms; logga rate effettivo, timestamp,
   buchi; esporta CSV. Richiesto ≥ 90 Hz effettivi.
2. **Background A (zero codice)**: registra 5 min con schermo spento usando Sensor Logger;
   esporta CSV; importalo nell'app e verifica continuità e rate.
3. **Background B1 (poco codice)**: in development build, attiva gli aggiornamenti di
   posizione in background (`expo-location`, `UIBackgroundModes: location`, permesso
   "Sempre") e verifica se `expo-sensors` continua a emettere campioni a schermo spento.
   Se regge 5 min, è la via più economica: nessun modulo nativo da scrivere.
4. **Background B2 (modulo nativo)**: solo se B1 non regge. Modulo iOS con `CoreMotion` a
   100 Hz (`CMSensorRecorder`/`CMMotionManager` su coda dedicata), `UIBackgroundModes`
   (audio o location) e scrittura su file; verifica 5 min schermo spento.
   B1/B2 sono hack accettabili solo perché l'app è sideloaded: non sono soluzioni da App Store.
5. **Calibrazione**: prova fermo, scivolata dritta, curve a sinistra/destra (anche a piedi)
   per validare frame e heading.
6. **Decisione**: scegli A, B1 o B2, documenta rate/batteria/limiti e l'impatto sulla privacy
   (permesso posizione "Sempre"). Se l'unica via è A (Sensor Logger + import), **chiedi
   conferma all'utente**: cambia l'esperienza d'uso. Se nessuna funziona entro il timebox,
   **fermati e riporta**: niente mock, niente "fatto".
   Protocollo di misura e criteri di lettura: [`docs/background.md`](docs/background.md).

**Verifica**: evidenza di una registrazione in background riuscita + rate misurabile.
**Checkpoint**: attendi conferma prima di costruire tutto il motore.

> **Esito (14/12)**: B1 verificata — 5 min a schermo bloccato, 100 Hz, 0% buchi,
> GPS attivo. Dettagli e limiti (GPS ~0,3 Hz) in [`docs/background.md`](docs/background.md).
> Non serve il modulo nativo CoreMotion; l'import CSV resta come supporto.

### Fase 3 — Motore metriche + test sintetici

Implementa in quest'ordine: ricampionamento/filtri → atteggiamento → calibrazione →
segmentazione → metriche. Test obbligatori:

- **Curva a raggio costante** (v=10 m/s, r=15 m): raggio stimato entro ±10%; slip < 5°.
- **Skid** (slip 20°): slip stimato > 15°.
- **Edge change**: onda di rollio con zero crossing noti; crossing e durata entro tolleranza.
- **Carico**: picco/minimo attesi da un profilo sintetico.
- **Vibrazione**: rumore in banda 25–40 Hz vs segnale pulito; RMS maggiore nel primo.
- **Buchi/rumore**: 5% campioni mancanti e rumore gaussiano; niente NaN, qualità "low".
- **L/R**: segnali speculari; etichette corrette.

**Verifica**: `npm test` verde; test del motore eseguibili senza telefono; coverage
ragionevole (≥ 80% statements su `engine/`). Prova anche un CSV reale importato.

### Fase 4 — UI, storage, import/export

Implementa le schermate, la registrazione, l'import con mappatura colonne, il riepilogo,
le soglie, l'export e il round-trip JSON. Gestisci permessi, errori e crash recovery.

**Verifica**: `npx tsc --noEmit`, lint e test verdi; sul telefono: registra, importa,
esporta e re-importa; nessun crash con CSV sporco.

### Fase 5 — Validazione a casa + report

Protocollo minimo: 5 min di camminata, 2 rampe di scale, 10 curve a piedi (cambio
direzione netto), un CSV di Sensor Logger, un test con due sessioni separate (senza merge).
Confronta la segmentazione con un video fatto col telefono (anche solo per contare le curve).
Installa la **release build** e ripeti il test in modalità aereo, senza Metro: è la
condizione d'uso reale in montagna.

Report finale: checklist OK/FAIL, decisioni (runner, SDK, firma, background), soglie usate,
limiti (pressione, GPS, femore≠sci, rate iOS), comandi quotidiani, prossimi passi
(neve + video, simmetria, merge 2 telefoni).

> **Esito (14/12)**: report in [`docs/report.md`](docs/report.md). Validazione a casa fatta
> con sessioni reali (100 Hz, 0 buchi, anche in modalità aereo); resta da fare la prova
> **sulla neve con video** per calibrare le soglie.

## 9. CHECKPOINT (bloccanti)

- **(a)** Prima di creare la repo pubblica e pushare.
- **(b)** Prima di ogni azione fisica sull'iPhone (Affida, login Apple ID con `xcross`,
  Modalità sviluppatore, install IPA).
- **(c)** Dopo la Fase 1: conferma che l'IPA è installata e l'app parte.
- **(d)** Dopo la Fase 2: conferma la strategia background scelta.
- **(e)** Se manca un dato critico (modello/versione iOS, auth `gh`, UDID), chiedi.
- **(f)** Se un comando fallisce 3 volte, cambia approccio e proponi l'alternativa.

## 10. VINCOLI

- Host: installa **solo** Docker (+ Compose), git, curl, jq, gh, `usbmuxd` +
  `libimobiledevice`, `pymobiledevice3` (venv) e `xcross`. Niente Node/JDK/SDK
  sull'host (se già presenti, non usarli).
- Repo **pubblica** obbligatoria per i runner macOS gratuiti; **zero segreti/token** in
  repo e workflow; mai credenziali Apple ID nel codice.
- Build iOS solo su GitHub Actions: su Linux è impossibile.
- Deliverable = app mobile. Niente full-stack web, niente Next.js; la logica delle
  metriche vive in TypeScript puro dentro l'app.
- Niente dipendenze fuori dallo stack Expo/RN senza motivazione nel report.
- Dati critici mancanti: chiedi, non stimare.
- Non dichiarare "validato" ciò che è solo sintetico o non testato.

## 11. IPOTESI E RISCHI DA VERIFICARE

| Ipotesi | Come verificarla | Se fallisce |
|---|---|---|
| Runner macOS gratuito per repo pubbliche | prima run verde + minuti fatturati 0 | ripensare la pipeline (runner self-hosted/altro) |
| Xcode 27 disponibile su runner gratuito | `xcodebuild -version` + `xcrun --sdk iphoneos --show-sdk-version` | fallback SDK 57 + `macos-15`, documentato |
| IPA senza firma ri-firmabile con Apple ID gratuito | prima install reale con `xcross` | ripiego su un Mac in prestito (Xcode) o certificato a pagamento |
| Anisette accettata da Apple | `xcross auth` completa login + 2FA | self-hostare `omnisette-server`, o certificato a pagamento |
| `expo-sensors` basta per il foreground | spike 60 s ≥ 90 Hz | import CSV / modulo nativo |
| Background IMU possibile | spike 5 min schermo spento | Sensor Logger + import, o stop e riprogetto |
| Sync due telefoni con marker | test a casa con due device (v2) | correzione drift più aggressiva / merge manuale |
| Soglie da letteratura | confronto con dati reali | taratura personale, default marcati "non validati" |
| Batteria al freddo | misura nella prova | power bank/custodia, riduzione rate |

Limiti fisici da scrivere nel report: a 100 Hz il Nyquist è 50 Hz (vibrazioni sopra non
misurabili); il GPS a 1 Hz è lento e rumoroso a bassa velocità; il femore non è lo sci;
la pressione plantare non c'è; il cold drain della batteria è reale.

## 12. OUTPUT ATTESO

- Progetto `curve/` con `Dockerfile`, `docker-compose.yml`, `.github/workflows/build-ios.yml`,
  `.gitignore`, app Expo SDK 58, `engine/` puro e test.
- Repo `pacchio1/curve` pubblica con run Actions verde, artifact IPA > 1 MB e release.
- App installata su iPhone iOS 26/27 e avviata; background risolto e documentato.
- `config/thresholds.json` con default e note; export JSON/CSV funzionanti.
- Report finale: checklist, decisioni, limiti, comandi quotidiani.

## 13. CRITERI DI ACCETTAZIONE

1. `docker run --rm hello-world` OK; `idevice_id -l` stampa un UDID.
2. `docker compose run --rm dev node -v` → ≥ 22.13; `java -version` OK.
3. `npx expo config --type public` → SDK 58, `ios.bundleIdentifier=com.pacchio1.curve`.
4. Spike foreground ≥ 90 Hz per 60 s; evidenza di registrazione background riuscita.
5. `npm test` verde con i test sintetici; import CSV reale senza crash.
6. Repo pubblica, run Actions verde, artifact IPA > 1 MB, IPA su release.
7. Dev build installata e avviata via `xcross` su iOS 26/27, log visibile.
8. **Release build** (senza `expo-dev-client`) avviata senza Metro/PC, anche in modalità aereo.
9. Report finale con checklist OK/FAIL, decisioni, soglie, limiti e prossimi passi.

## 14. RISORSE

- `env.md` (ambiente), `Dockerfile`, `docker-compose.yml`, `build-ios.yml` (riferimento).
- Expo SDK 58: `docs.expo.dev/versions/v58.0.0/` (sensors, location, prebuild, dev client).
- phyphox e Sensor Logger (export CSV, rate e background).
- Carv blog (metriche divulgative, non specifica proprietaria).
- Letteratura su carve/skid da IMU (Salzburg Research/Neuwirth, Snyder, Martínez).
- AltStore Classic 2.3 / SideStore 0.7 / netmuxd / jitterbugpair.
- `gh` docs per `gh auth login`, `gh repo create`, `gh run watch`.
