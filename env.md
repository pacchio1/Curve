# PROMPT — Setup ambiente dev Linux per app iOS testabile su iPhone (zero costi)

**Come si usa:** apri il tuo agente di coding (Claude Code, Cursor, Copilot Workspace, ZCode…), copia **tutto il blocco delimitato dalle due righe `---`** e incollalo. Prima di inviare, compila i 3 campi nella sezione «PARAMETRI». L'agente impiega circa 20–40 minuti.

I file `Dockerfile`, `docker-compose.yml` e `build-ios.yml` in questa cartella sono il risultato atteso delle fasi 2–3: puoi copiarli tu stesso nel progetto per risparmiare tempo (all'agente resta solo da adattarli e verificarli).

> **Stato al 2026-12-13.** Questo file è la specifica ambiente usata da `test.md`.
> Versioni validate: Expo **SDK 58** (RN 0.88), Node **≥ 22.13**, runner macOS con
> **Xcode 27**, firma/install con **xcross 2.3** (AltServer non funziona più: FASE 4).
> Se cambi host o data, ri-esegui i controlli della FASE 0 e aggiorna il report.

---

## RUOLO
Agisci come ingegnere DevOps/mobile senior su questo PC Linux. Nessuno può rispondere alle tue domande a metà lavoro: prendi tu le decisioni ragionevoli e documentale nel report finale. Se lo stesso comando fallisce 3 volte, cambia approccio invece di insistere. Quando serve un'azione fisica (toccare l'iPhone, fare login, attivare impostazioni), stampa le istruzioni esatte passo-passo e attendi che l'utente confermi prima di proseguire.

## OBIETTIVO
Montare un ambiente di sviluppo completo per un'app mobile iOS **testabile gratis sul proprio iPhone**, senza Mac e senza Apple Developer Program (99 $/anno):

1. Host Linux pulito: solo Docker, git e i tool USB per parlare con l'iPhone.
2. Tutto il toolchain pesante (Node, JDK, Android SDK, librerie di build) dentro **Docker**.
3. Le build iOS girano su **GitHub Actions** (runner macOS, gratis per repo pubbliche) e producono una **IPA senza firma**.
4. L'IPA viene firmata e installata sull'iPhone con **xcross** e un Apple ID gratuito (app valida 7 giorni, re-install in 30 s). `AltServer-Linux` è fermo al 2022 e non funziona più: vedi FASE 4.
5. Verifica end-to-end e report finale con i comandi quotidiani.

## PARAMETRI
- NOME_APP = [es. miaapp] (usalo per: cartella progetto, nome repo GitHub, scheme Xcode)
- REPO_GITHUB = [es. tuouser/miaapp]
- STACK = React Native + Expo **SDK 58** (template `default@sdk-58`). Se l'utente vuole Flutter o Swift nativo, adatta le fasi 2–3 e segnala le differenze nel report.

## VINCOLI DURI
- Sull'host installare SOLO: Docker (+ plugin Compose), git, curl, jq, gh (se assente), usbmuxd + libimobiledevice (accesso USB diretto all'iPhone); per il refresh Wi-Fi anche netmuxd + libavahi-compat-libdnssd. NIENTE Node/JDK/SDK sull'host: tutto nel container.
- Le build iOS sono impossibili su Linux: avvengono SOLO su GitHub Actions.
- La repo va creata **pubblica**: i runner macOS standard sono gratis e illimitati solo per repo pubbliche (private = minuti a pagamento, moltiplicatore 10x). Non committare mai segreti o token.
- Ogni fase termina con una verifica reale (comando + output atteso). Se la verifica fallisce: correggi, ri-verifica. Non saltare mai una verifica.

## FASE 0 — Ambiente host
1. Rileva distro e architettura (`cat /etc/os-release`, `uname -m`, `command -v pacman rpm-ostree apt brew`) e adatta i comandi:
   - **Arch/CachyOS**: `pacman -S --needed docker docker-compose usbmuxd libimobiledevice gh jq`; se un pacchetto non è nei repo, usa AUR (`yay`) o `brew`, non forzare.
   - **Fedora atomic/Bluefin**: sistema immutabile (Universal Blue); preferisci `brew install usbmuxd libimobiledevice gh jq` e Docker/Podman già presente. Se `usbmuxd` da brew non parte come servizio/udev, usa `rpm-ostree install usbmuxd` e riavvia (è l'eccezione sensata al "niente layering").
   - **Debian/Ubuntu**: `apt install docker.io usbmuxd libimobiledevice-utils gh jq`; il nome del pacchetto lib varia (`libimobiledevice6` o `libimobiledevice-1.0-6`): verifica con `apt-cache search libimobiledevice`.
2. Installa/verifica Docker; aggiungi l'utente al gruppo docker (`sudo usermod -aG docker $USER`, poi serve un re-login o `newgrp docker`); verifica con `docker run --rm hello-world`.
3. Installa `usbmuxd` e `libimobiledevice` (per `idevice_id`, `idevicesyslog`, `idevicescreenshot`), più `jq` e `gh` se assenti. `gh` può essere presente ma non autenticato: `gh auth status`, poi `gh auth login`.
4. **Verifica**: collega l'iPhone via USB → tocca «Affida» sul telefono → `idevice_id -l` deve stampare l'UDID. Se `libimobiledevice` c'è ma il comando fallisce, controlla che `usbmuxd` sia attivo (systemd) prima di incolpare il telefono. Su iOS 16+ la «Modalità sviluppatore» compare solo dopo il primo sideload (Fase 4).

## FASE 1 — Scaffold del progetto (Node usa-e-getta, zero sporco sull'host)
1. `mkdir -p ~/dev && cd ~/dev`
2. `docker run --rm -v "$PWD":/out -w /out node:22-bookworm npx --yes create-expo-app@latest NOME_APP --template default@sdk-58`
   - Il template di default crea ancora SDK 57: il flag `--template default@sdk-58` è obbligatorio.
   - Se il template non esiste più, crea il progetto e poi `npx expo install expo@^58.0.0 --fix`.
3. `cd NOME_APP`
   - Se il progetto deve vivere in una repo **già esistente** (come `curve`), scaffolda in
     una cartella temporanea e copia tutto nella root del repo, escludendo `.git`.
4. Imposta in `app.json` **prima del prebuild**: `name`, `slug`, `scheme`,
   `ios.bundleIdentifier` (es. `com.pacchio1.curve`), `android.package`, `ios.supportsTablet: false`
   e le stringhe permessi (`NSMotionUsageDescription`, location se usata). Senza bundle id
   il prebuild in CI può chiedere input e bloccarsi.
5. **Verifica**: esistono `package.json`, `app.json`, `package-lock.json` (se manca il lockfile, esegui `docker run --rm -v "$PWD":/p -w /p node:22-bookworm npm install`); `npx expo config --type public` mostra SDK 58 e il bundle id.

## FASE 2 — Docker con tutte le librerie
Crea nella root del progetto `Dockerfile` e `docker-compose.yml` così come sono nei file di riferimento allegati (se non hai i file, genera quelli seguenti), poi builda e verifica.

Dockerfile:
```dockerfile
FROM node:22-bookworm
ENV DEBIAN_FRONTEND=noninteractive
# Librerie di build generiche (node-gyp / pacchetti npm nativi)
RUN apt-get update && apt-get install -y --no-install-recommends \
      git curl wget unzip zip ca-certificates \
      openjdk-17-jdk \
      python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
# Android SDK (opzionale: serve solo per build Android locali)
ENV ANDROID_HOME=/opt/android-sdk \
    PATH=/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:/opt/android-sdk/build-tools/36.0.0:${PATH}
ARG CMDLINE_TOOLS_URL=https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
RUN curl -fsSL "$CMDLINE_TOOLS_URL" -o /tmp/clt.zip \
 && mkdir -p "${ANDROID_HOME}/cmdline-tools" \
 && unzip -q /tmp/clt.zip -d "${ANDROID_HOME}/cmdline-tools" \
 && mv "${ANDROID_HOME}/cmdline-tools/cmdline-tools" "${ANDROID_HOME}/cmdline-tools/latest" \
 && rm /tmp/clt.zip \
 && yes | sdkmanager --licenses > /dev/null \
 && sdkmanager --install "platform-tools" "platforms;android-36" "build-tools;36.0.0"
WORKDIR /project
CMD ["bash"]
```

docker-compose.yml:
```yaml
services:
  dev:
    build: .
    image: mobile-dev
    working_dir: /project
    user: "${UID:-1000}:${GID:-1000}"   # file del volume restano tuoi, non di root
    stdin_open: true
    tty: true
    volumes:
      - ./:/project
    ports:
      - "8081:8081"   # Metro / Expo dev server
      - "19006:19006" # Expo web
    environment:
      - EXPO_NO_TELEMETRY=1
      - HOME=/tmp     # cache npm/Expo fuori da /root
      # Se il QR di Expo punta a un IP sbagliato, scommenta e metti l'IP LAN del PC:
      # - REACT_NATIVE_PACKAGER_HOSTNAME=192.168.1.50
```

Verifica: `docker compose build` (5–10 min la prima volta), poi `docker compose run --rm dev node -v && java -version && sdkmanager --list_installed | head`. `node -v` deve essere **≥ 22.13** (requisito di Expo SDK 58). Se sull'host c'è già un Node più recente, **non usarlo** per il progetto: tutto passa dal container.

**Nota PATH:** esegui i comandi come `docker compose run --rm dev <cmd>`, **senza** `sh -l`. Una login shell ricarica `/etc/profile` e perde il `PATH` con l'Android SDK (`sdkmanager: not found` anche se il pacchetto è installato).

## FASE 3 — CI: build IPA su runner macOS
Crea `.github/workflows/build-ios.yml` come nel file di riferimento (`build-ios.yml`): trigger su push main + `workflow_dispatch`, steps: checkout → setup-node 22 con cache npm → `npm ci` → `npx expo prebuild -p ios --no-install` → `npx pod-install ios` → `xcodebuild` con `CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY=""` → zip `Payload/` in IPA → `upload-artifact` → pubblicazione della IPA su una **GitHub Release** (URL pubblico: serve alla Fase 4 per l'install da Safari).

**Runner e Xcode (importante).** Nessuno dei runner "vecchi" ha l'SDK iOS 27: `macos-15` arriva a Xcode 26.3 (SDK iOS 26.2) e `macos-26` a Xcode 26.6 (SDK iOS 26.x). Expo SDK 58 è costruito per iOS 27, quindi l'unico runner gratuito corretto è **`xcode-27`** (arm64). Logga sempre:
```bash
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-version   # su xcode-27 deve essere 27.x
```
Se `xcode-27` non è disponibile, fermati e proponi il fallback documentato (`macos-26` con SDK iOS 26, oppure SDK 57 + `macos-15`), senza downgrade silenziosi. Aggiorna le action a `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`. Scopri workspace e scheme con `xcodebuild -list -workspace ios/*.xcworkspace` e cerca l'app prodotta con `find build/Build/Products/Release-iphoneos -name '*.app'`, senza assumere il nome.

Poi:
1. `git init`, `.gitignore` con `node_modules/`, `.expo/`, `build/`, `Payload/`, commit iniziale.
2. Crea la repo pubblica e pusha: con `gh repo create REPO_GITHUB --public --source . --push` (se `gh` non è autenticato, chiedi all'utente di fare `gh auth login`, oppure stampa i passi manuali per crearla dal browser).
3. Attendi il run verde (`gh run watch` o pagina Actions). Se rosso: leggi i log, correggi, ri-pusa.
4. **Verifica**: la run ha un artifact `NOME_APP-unsigned-ipa-release` (>1 MB) e la release contiene la IPA scaricabile.

## FASE 4 — Deploy: dall'IPA allo schermo dell'iPhone
> **Verificato il 2026-12-13.** `AltServer-Linux` (v0.0.5, 2022) **non funziona più**:
> scarica l'anisette, poi fallisce con `Unable to sign you in to your Apple Account
> (-36607)` prima di valutare la password. Causa: da ottobre 2026 Apple rifiuta le
> identità prodotte dai server `anisette-v3`/ADI Android (`-80045`, vedi
> `Dadoum/anisette-v3-server#61`). Cambiare endpoint non serve; **non insistere**.
> Il percorso che funziona è **xcross** (sotto): firma e installa da Linux, senza Mac.

1. **Installa xcross** (binario AOT, nessun Dart/Swift richiesto per il solo `install`):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/arxdeus/xcross/main/install.sh \
     | INSTALL_DIR="$HOME/.local/bin" sh
   ```
2. **`pymobiledevice3`** su Python ≥ 3.13 (xcross lo usa per installare/avviare):
   ```bash
   python3 -m venv ~/.local/share/pymd3
   ~/.local/share/pymd3/bin/pip install pymobiledevice3
   ln -sf ~/.local/share/pymd3/bin/pymobiledevice3 ~/.local/bin/pymobiledevice3
   pymobiledevice3 usbmux list        # deve vedere l'iPhone
   ```
3. **Login Apple ID** (azione fisica: password + codice 2FA):
   ```bash
   xcross auth --apple-id <email>
   ```
   L'anisette arriva da `https://mac-ani.jkcoxson.com` (default, sovrascrivibile con
   `--anisette-url`); le credenziali vanno solo ad Apple. La sessione resta in
   `~/.config/xcross/grandslam-session.json` e non richiede più la password.
4. **Firma e installa** (azione fisica: telefono collegato):
   ```bash
   xcross install curve-unsigned-release.ipa --no-launch
   ```
   Al primo install registra un App ID prefissato (`XCR-XXXX.<BUNDLE_ID>`, per non
   collidere con altri team). Per mantenere l'id esatto: `XCROSS_BUNDLE_ID=original`.
   `--no-launch` evita il tunnel CoreDevice (che richiede `sudo`); l'app si apre dall'icona.
5. Sul iPhone: Impostazioni → Privacy e sicurezza → **Modalità sviluppatore** → ON →
   riavvio. Se l'app si chiude subito: Impostazioni → Generali → VPN e gestione
   dispositivi → autorizza `Apple Development: <email>`.
6. **Verifica**: `pymobiledevice3 apps list` mostra il bundle; l'icona compare; l'app parte.
   Log: `idevicesyslog | grep -i NOME_APP` (oppure `xcross inspect logs --app <bundle>`).
7. **Scadenza 7 giorni** (account gratuito: 3 app, 10 App ID/settimana): si ri-installa con
   lo stesso `xcross install` in ~30 s, senza reinserire la password. Annotalo nei comandi
   quotidiani; non serve tenere acceso nessun server. Procedura completa, troubleshooting
   e stato dell'ambiente: [`docs/ios-deploy.md`](docs/ios-deploy.md).

## FASE 5 — Verifica finale e report
Stampa un report con:
- checklist di accettazione (sotto) con stato OK/FAIL per ogni punto;
- le decisioni prese (distro, template scelto, nomi, eventuali adattamenti per Flutter/nativo);
- i comandi quotidiani:
  - sviluppo live (loop principale): `docker compose run --rm dev npx expo start --tunnel` → QR → **development build** installata (Expo Go solo se supporta SDK 58);
  - build iOS reale: `git push` → Actions → release; install: `xcross install curve-unsigned-release.ipa --no-launch`;
  - log: `idevicesyslog | grep -i NOME_APP`; screenshot: `idevicescreenshot shot.png`.
- Documenti collegati: `docs/ios-deploy.md` (firma e rinnovo), `docs/background.md`
  (test schermo spento), `docs/app-store.md` (pubblicazione e TestFlight).

**Criteri di accettazione:**
1. `docker run --rm hello-world` OK e `idevice_id -l` stampa un UDID;
2. `docker compose run --rm dev node -v` → v22.x, **≥ 22.13**;
3. repo pubblica creata e pushata, run Actions **verde**, artifact IPA > 1 MB, IPA pubblicata su release;
4. app installata e avviata sull'iPhone via **xcross** (certificato autorizzato, Modalità sviluppatore attiva);
5. `xcross install` documentato come re-sign settimanale;
6. report finale consegnato.

## INSIDIE NOTEVOLI
- **SDK 58 vs template**: `create-expo-app` senza flag oggi crea già SDK 58, ma il tag `latest` può cambiare: usa `--template default@sdk-58` e verifica `package.json`.
- **Xcode 27**: `macos-15` ha solo Xcode 16; SDK 58 è per iOS 27. Logga `xcodebuild -version` e lo SDK iPhoneOS, e usa `macos-26`/`xcode-27`. Se non disponibili, fallback SDK 57 documentato.
- **Expo Go**: la versione SDK 58 potrebbe non essere subito sull'App Store; per sensori in background e moduli nativi serve un **development build** (`expo-dev-client`), non Expo Go.
- **QR Expo dentro Docker**: se il telefono non si connette, usa `--tunnel` oppure imposta `REACT_NATIVE_PACKAGER_HOSTNAME=<IP LAN del PC>`.
- **Scheme Xcode**: il nome scheme di default = campo `name` di app.json; verifica con `xcodebuild -list -workspace ios/*.xcworkspace` prima del build. Dopo `pod install` la lista contiene anche gli scheme delle pod: filtra quello uguale al nome del `.xcodeproj`.
- **CocoaPods** è preinstallato nell'immagine macOS runner; se mancante: `sudo gem install cocoapods`.
- **Limiti Apple ID gratuito**: 3 app installate contemporaneamente, 10 App ID ogni 7 giorni, app valida 7 giorni (si neutralizza con un `xcross install` periodico).
- **Niente certificati enterprise comprati** (revoca improvvisa) e **niente segreti** nella repo pubblica.
- **AltServer/AltStore non funzionano più** (anisette bloccata da Apple, `-36607`): non perdere tempo, usa xcross.
- **UI iOS 26/27**: l'header nativo è translucido e copre il contenuto; usa `headerShown: false` + `SafeAreaView` per schermata.

---
