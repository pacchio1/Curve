# PROMPT — Setup ambiente dev Linux per app iOS testabile su iPhone (zero costi)

**Come si usa:** apri il tuo agente di coding (Claude Code, Cursor, Copilot Workspace, ZCode…), copia **tutto il blocco delimitato dalle due righe `---`** e incollalo. Prima di inviare, compila i 3 campi nella sezione «PARAMETRI». L'agente impiega circa 20–40 minuti.

I file `Dockerfile`, `docker-compose.yml` e `build-ios.yml` in questa cartella sono il risultato atteso delle fasi 2–3: puoi copiarli tu stesso nel progetto per risparmiare tempo (all'agente resta solo da adattarli e verificarli).

---

## RUOLO
Agisci come ingegnere DevOps/mobile senior su questo PC Linux. Nessuno può rispondere alle tue domande a metà lavoro: prendi tu le decisioni ragionevoli e documentale nel report finale. Se lo stesso comando fallisce 3 volte, cambia approccio invece di insistere. Quando serve un'azione fisica (toccare l'iPhone, fare login, attivare impostazioni), stampa le istruzioni esatte passo-passo e attendi che l'utente confermi prima di proseguire.

## OBIETTIVO
Montare un ambiente di sviluppo completo per un'app mobile iOS **testabile gratis sul proprio iPhone**, senza Mac e senza Apple Developer Program (99 $/anno):

1. Host Linux pulito: solo Docker, git e i tool USB per parlare con l'iPhone.
2. Tutto il toolchain pesante (Node, JDK, Android SDK, librerie di build) dentro **Docker**.
3. Le build iOS girano su **GitHub Actions** (runner macOS, gratis per repo pubbliche) e producono una **IPA senza firma**.
4. L'IPA viene installata sull'iPhone con **AltStore + AltServer-Linux**: firma gratuita col tuo Apple ID (app valida 7 giorni, re-sign automatico mentre AltServer è raggiungibile).
5. Verifica end-to-end e report finale con i comandi quotidiani.

## PARAMETRI
- NOME_APP = [es. miaapp] (usalo per: cartella progetto, nome repo GitHub, scheme Xcode)
- REPO_GITHUB = [es. tuouser/miaapp]
- STACK = React Native + Expo (ultima SDK stabile, template default). Se l'utente vuole Flutter o Swift nativo, adatta le fasi 2–3 e segnala le differenze nel report.

## VINCOLI DURI
- Sull'host installare SOLO: Docker, git, curl, jq, gh (se assente), usbmuxd + libimobiledevice (servono accesso USB diretto all'iPhone). NIENTE Node/JDK/SDK sull'host: tutto nel container.
- Le build iOS sono impossibili su Linux: avvengono SOLO su GitHub Actions.
- La repo va creata **pubblica**: i runner macOS standard sono gratis e illimitati solo per repo pubbliche (private = minuti a pagamento, moltiplicatore 10x). Non committare mai segreti o token.
- Ogni fase termina con una verifica reale (comando + output atteso). Se la verifica fallisce: correggi, ri-verifica. Non saltare mai una verifica.

## FASE 0 — Ambiente host
1. Rileva distro e architettura (`cat /etc/os-release`, `uname -m`) e adatta i comandi (apt/dnf/pacman).
2. Installa/verifica Docker; aggiungi l'utente al gruppo docker (`sudo usermod -aG docker $USER`, poi serve un re-login o `newgrp docker`); verifica con `docker run --rm hello-world`.
3. Installa `usbmuxd`, `libimobiledevice6`, `libimobiledevice-utils` (per `idevice_id`, `idevicesyslog`, `idevicescreenshot`), più `jq` e `gh` se assenti.
4. **Verifica**: collega l'iPhone via USB → tocca «Affida» sul telefono → `idevice_id -l` deve stampare l'UDID. Su iOS 16+ la «Modalità sviluppatore» compare solo dopo il primo sideload (Fase 4).

## FASE 1 — Scaffold del progetto (Node usa-e-getta, zero sporco sull'host)
1. `mkdir -p ~/dev && cd ~/dev`
2. `docker run --rm -v "$PWD":/out -w /out node:22-bookworm npx --yes create-expo-app@latest NOME_APP`
3. `cd NOME_APP`
4. **Verifica**: esistono `package.json`, `app.json`, `package-lock.json` (se manca il lockfile, esegui `docker run --rm -v "$PWD":/p -w /p node:22-bookworm npm install`).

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
    stdin_open: true
    tty: true
    volumes:
      - ./:/project
    ports:
      - "8081:8081"   # Metro / Expo dev server
      - "19006:19006" # Expo web
    environment:
      - EXPO_NO_TELEMETRY=1
      # Se il QR di Expo punta a un IP sbagliato, scommenta e metti l'IP LAN del PC:
      # - REACT_NATIVE_PACKAGER_HOSTNAME=192.168.1.50
```

Verifica: `docker compose build` (5–10 min la prima volta), poi `docker compose run --rm dev node -v && java -version && sdkmanager --list_installed | head`.

## FASE 3 — CI: build IPA su runner macOS
Crea `.github/workflows/build-ios.yml` come nel file di riferimento (`build-ios.yml`): trigger su push main + `workflow_dispatch`, runner `macos-15`, steps: checkout → setup-node 22 con cache npm → `npm ci` → `npx expo prebuild -p ios --no-install` → `npx pod-install ios` → `xcodebuild` con `CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY=""` → zip `Payload/` in IPA → `upload-artifact` → pubblicazione della IPA su una **GitHub Release** (URL pubblico: serve alla Fase 4 per l'install da Safari).

Poi:
1. `git init`, `.gitignore` con `node_modules/`, `.expo/`, `build/`, `Payload/`, commit iniziale.
2. Crea la repo pubblica e pusha: con `gh repo create REPO_GITHUB --public --source . --push` (se `gh` non è autenticato, chiedi all'utente di fare `gh auth login`, oppure stampa i passi manuali per crearla dal browser).
3. Attendi il run verde (`gh run watch` o pagina Actions). Se rosso: leggi i log, correggi, ri-pusa.
4. **Verifica**: la run ha un artifact `NOME_APP-unsigned-ipa` (>1 MB) e la release contiene la IPA scaricabile.

## FASE 4 — Deploy: dall'IPA allo schermo dell'iPhone
1. **AltServer-Linux** (github.com/NyaMisty/AltServer-Linux, release: asset `AltServer-x86_64`, `AltServer-aarch64`, `AltServer-armv7`, `AltServer-i586`):
   ```bash
   mkdir -p ~/opt/altserver && cd ~/opt/altserver
   # uname -m restituisce x86_64 o aarch64: coincide col nome dell'asset (per armv7/i586 scarica a mano)
   curl -fsSL -o AltServer https://github.com/NyaMisty/AltServer-Linux/releases/latest/download/AltServer-$(uname -m)
   chmod +x AltServer && ./AltServer
   ```
   Installa le dipendenze indicate nel README della repo (usbmuxd, libimobiledevice, zenity se lo richiede). Lascialo girare: serve per installare AltStore e per il re-sign.
2. **AltStore sul telefono** (azione fisica): da AltServer → «Install AltStore» → seleziona il device → login con **Apple ID gratuito** (se 2FA attiva, usa il codice o una password specifica per app generata su appleid.apple.com).
3. Sul iPhone: Impostazioni → Privacy e sicurezza → **Modalità sviluppatore** → ON → riavvio (compare dopo il primo sideload).
4. Installa la IPA: in Safari sul telefono apri l'URL della release della Fase 3 → scarica la IPA → nel menu Condividi di File/Safari → **AltStore** → installa. (Il telefono deve essere sulla stessa rete Wi-Fi del PC, o via USB, con AltServer attivo.)
5. **Verifica**: l'icona compare, l'app parte; in un secondo terminale `idevicesyslog | grep -i NOME_APP` mostra i log quando l'app gira.
6. **Bonus** (consigliato): unit systemd per tenere AltServer sempre attivo e far ri-firmare le app automaticamente prima dei 7 giorni.

## FASE 5 — Verifica finale e report
Stampa un report con:
- checklist di accettazione (sotto) con stato OK/FAIL per ogni punto;
- le decisioni prese (distro, template scelto, nomi, eventuali adattamenti per Flutter/nativo);
- i comandi quotidiani:
  - sviluppo live (loop principale, nessuna build): `docker compose run --rm dev npx expo start --tunnel` → QR → app **Expo Go** dall'App Store;
  - build iOS reale: `git push` → Actions → release → Safari sul telefono → Condividi → AltStore;
  - log: `idevicesyslog | grep -i NOME_APP`; screenshot: `idevicescreenshot shot.png`.

**Criteri di accettazione:**
1. `docker run --rm hello-world` OK e `idevice_id -l` stampa un UDID;
2. `docker compose run --rm dev node -v` → v22.x;
3. repo pubblica creata e pushata, run Actions **verde**, artifact IPA > 1 MB, IPA pubblicata su release;
4. app installata e avviata sull'iPhone via AltStore;
5. AltServer attivo (o servizio systemd) per il re-sign;
6. report finale consegnato.

## INSIDIE NOTEVOLI
- **QR Expo dentro Docker**: se il telefono non si connette, usa `--tunnel` oppure imposta `REACT_NATIVE_PACKAGER_HOSTNAME=<IP LAN del PC>`.
- **Scheme Xcode**: il nome scheme di default = campo `name` di app.json; verifica con `xcodebuild -list -workspace ios/*.xcworkspace` prima del build.
- **CocoaPods** è preinstallato nell'immagine macOS runner; se mancante: `sudo gem install cocoapods`.
- **Limiti Apple ID gratuito**: 3 app installate contemporaneamente, 10 App ID ogni 7 giorni, app valida 7 giorni (il re-sign di AltServer li neutralizza).
- **Niente certificati enterprise comprati** (revoca improvvisa) e **niente segreti** nella repo pubblica.
- **iOS 17+**: il refresh Wi-Fi di AltServer-Linux a volte richiede un passaggio USB periodico — tieni il cavo a portata di mano.

---
