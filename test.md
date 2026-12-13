Obiettivo

Costruire curve, app mobile (React Native + Expo, ultima SDK stabile) che stima la qualità del carving nello sci di discesa a partire dai dati IMU di due smartphone (uno per tibia), calcolando le metriche definite nella sezione "Contesto e fatti" (slip angle, edge angle, edge change, raggio, carico, vibrazione, simmetria, carving %). Montare su questo PC Linux l'ambiente completo per provarla gratis sul proprio iPhone senza Mac e senza Apple Developer Program: toolchain pesante in Docker, build IPA senza firma su GitHub Actions (runner macOS, gratis per repo pubbliche), install via AltStore + AltServer-Linux con firma gratuita Apple ID (app valida 7 giorni, re-sign automatico). Criterio di successo: run Actions verde con IPA > 1 MB su release pubblica, app installata e avviata sull'iPhone, AltServer attivo per il re-sign.
Contesto e fatti
Cosa misurano le app tipo Carv (il tuo riferimento)

Carv usa due sensori sugli attacchi/scarpone: un IMU (accelerometro+giroscopio) + una pedana di pressione. Le metriche note sono edge angle (con "early edging": picco angolo entro ~33% della curva), percentuale di carving, transizione degli spigoli, simmetria destra/sinistra, carico, G-force. La parte di pressione nel plantare non la puoi replicare con telefoni; la parte cinematica (IMU) sì, quasi tutta. È esattamente il campo della ricerca scientifica: esistono lavori validati che classificano curva tallonata vs carving da IMU (es. Salzburg Research, Neuwirth 2020; Snyder 2022 sull'edge angle; Martínez 2019 sulla rilevazione curve via giroscopio). Quindi non stai inventando niente, stai facendo "poor man's sports science".
Setup pratico con 2 telefoni

    Montaggio: uno per tasca. Fisso = fondamentale: un telefono che ondeggia in tasca produce dati inutili. La tibia in carving segue bene il rollio dello sci.
    Acquisizione: phyphox (gratis, iOS/Android, export CSV) o Sensor Logger. Accel+gyro a 100 Hz basta per edge angle e slip; se puoi usare rate raw più alti (Android 200-500 Hz) misuri anche le vibrazioni. GPS a 1 Hz per velocità, barometro per il dislivello.
    Modalità aereo per batteria e per non perdere campioni; batteria soffre il freddo, quindi dentro il pantalone, vicino al corpo.
    Sincronizzazione tra i due telefoni: è il punto critico. Fai 3-4 colpi netti (bate/colpisci la protesi) con entrambi montati prima e dopo ogni sessione: allinei i log per cross-correlazione dei picchi. I clock di cristalli diversi derivano ~20-50 ppm, cioè fino a ~100-200 ms all'ora: appunto per questo il resync periodicamente, o correggi drift per tratti allineando gli edge-change.

Le metriche che contano per il carving (in ordine di importanza)

    Slip angle (angolo di deriva) — LA metrica del carving: angolo tra direzione dello sci e direzione della velocità. In carve puro è ~0-5°, tallonando 10-30°. Trucco che ti evita di dipendere dal GPS: in fase di carve la componente orizzontale della forza misurata punta al centro della curva, quindi la velocità è perpendicolare a quella direzione → slip = heading sci − direzione forza, calcolabile dal solo IMU.
    Profilo dell'edge angle — rollio di ogni tibia rispetto al piano della pista (stima d'atteggiamento tipo filtro di Madgwick, e il giroscopio corregge l'accelerometro). Zeri di calibrazione: fermo con sci a spigolo zero su pista. Guardi: picco per curva, se la crescita è progressiva (buono) o a gradino (tallonamento), early vs late edging.
    Qualità dell'edge change — zero crossing del yaw rate verticale = momento di cambio spigolo (è l'algoritmo validato di Martínez e colleghi). Misuri quanto velocemente il rollio attraversa lo zero: flip rapido e deciso = carving dinamico; pausa o pivoting lento = no.
    Raggio di curva — r = v/ω (velocità GPS ÷ yaw rate) nel punto di massima inclinazione. Raggio costante durante la curva = carve; raggio che cambia bruscamente = tallonamento.
    Profilo di carico (G) — forza totale lungo la normale alla pista: scarico alla transizione (0,2-0,5 g) → picco all'apice (1,5-2,5 g a seconda di velocità ed angolo). Con DUE telefoni: rapporto carico gamba esterna/interna come proxy del carico sugli sci (nel carving l'esterna domina chiaramente).
    Indice di skid da vibrazione — RMS della banda alta (>20-30 Hz) dell'accelerometro: tallonando il cantuccio striscia sulla neve e vibra ampiamente, in carve è tutto più pulito. Richiede montaggio rigido.
    Simmetria — confronta curve a destra vs sinistra (durata, edge angle di picco, carico) e i due telefoni tra loro. La maggior parte degli sciatori è asimmetrica: è la metrica più azionabile per migliorare.
    Carving % — frazione del tempo di curva con slip < soglia e vibrazione bassa: la metrica "da app".

Come rendere tutto questo una valutazione

Non fidarti delle soglie teoriche: calibrati da solo. Fai 5 tracce di carving puro (medie, spigoli netti) e 5 di tallonamento voluto, e guarda dove cadono le distribuzioni di slip angle e vibrazione: lì metti le soglie. Valida poi col video (un amico che filma 5-6 curve, o un telefono al petto) verificando che i confini di curva rilevati corrispondano a ciò che si vede.
Cosa farai peggio di Carv

Pressione nel plantare (quindi equilibrio avanti/dietro e interno/esterno dentro il piede solo approssimati), feedback audio in tempo reale, e robustezza pratica (freddo, sync, rischio telefono in caduta — usa custodia imbottita). Però per valutare il carving — che è cinematicamente slip angle + edge angle + timing — due telefoni ben montati ti danno l'80% della storia, con la simmetria per-gamba come bonus.
L'ambiente di sviluppo (l'"env" referenziato)

    Stack: React Native + Expo, ultima SDK stabile, template default. Flutter o Swift nativo solo se esplicitamente richiesto: si adattano le Fasi 2–3 (Flutter: container con flutter SDK e build a blocchi in CI; Swift nativo: si elimina Expo prebuild e si committa il progetto Xcode) e si segnala nel report.
    Host Linux pulito: installare SOLO Docker, git, curl, jq, gh (se assente), usbmuxd + libimobiledevice6/utils (idevice_id, idevicesyslog, idevicescreenshot per parlare con l'iPhone via USB). Vietato Node/JDK/SDK sull'host: tutto nel container.
    Container mobile-dev: da node:22-bookworm + OpenJDK 17 + python3/make/g++ (node-gyp) + Android SDK cmdline-tools (platform-tools, platforms;android-36, build-tools;36.0.0). docker-compose.yml con volume ./:/project, porte 8081 (Metro/Expo) e 19006 (Expo web), EXPO_NO_TELEMETRY=1, opzionale REACT_NATIVE_PACKAGER_HOSTNAME=<IP_LAN>.
    Build iOS solo su GitHub Actions (impossibili su Linux): runner macos-15, gratuito e illimitato SOLO per repo pubbliche (private = minuti a pagamento, moltiplicatore ×10). Pipeline: checkout → setup-node 22 con cache npm → npm ci → npx expo prebuild -p ios --no-install → npx pod-install ios → xcodebuild con CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY="" → zip Payload/ in IPA → upload-artifact → pubblicazione IPA su GitHub Release (URL pubblico: serve a Safari in Fase 4). Trigger: push su main + workflow_dispatch.
    Install sul telefono: AltServer-Linux (github.com/NyaMisty/AltServer-Linux; asset AltServer-x86_64 / -aarch64 / -armv7 / -i586, scegliere con uname -m) + AltStore; firma gratuita con Apple ID (se 2FA attiva: password specifica per app da appleid.apple.com); app valida 7 giorni, re-sign automatico finché AltServer è raggiungibile (iOS 17+: il refresh Wi-Fi a volte richiede un passaggio USB periodico — tenere il cavo a portata di mano).
    Limiti Apple ID gratuito: max 3 app installate contemporaneamente, 10 App ID ogni 7 giorni (il re-sign di AltServer neutralizza la scadenza dei 7 giorni). Niente certificati enterprise comprati (revoca improvvisa). Zero segreti/token nella repo pubblica.
    Modalità sviluppatore iOS 16+: compare solo dopo il primo sideload (Fase 4), poi Impostazioni → Privacy e sicurezza → ON → riavvio.
    Insidie note: QR Expo dentro Docker → usare --tunnel o REACT_NATIVE_PACKAGER_HOSTNAME; scheme Xcode di default = campo name di app.json (verificare con xcodebuild -list -workspace ios/*.xcworkspace); CocoaPods preinstallato sui runner macOS (se mancante: sudo gem install cocoapods).

Fatti rilevati su questo host (verificati in sessione, 2026-12-13)

    OS: Debian GNU/Linux 13 (trixie), architettura x86_64 → comandi apt.
    Presenti: git 2.47.3, curl, jq, sudo (richiede password), systemctl.
    Assenti: Docker, gh, usbmuxd, libimobiledevice (idevice_id/idevicesyslog) → vanno installati in Fase 0.
    Nessun device Apple rilevato su USB → l'iPhone non è collegato (o si lavora da un altro PC): serve l'azione fisica di Fase 0 prima di proseguire oltre la Fase 2.

Ipotesi da verificare (non dare per scontate)

    Runner macOS gratuito per repo pubbliche — si verifica con la prima run verde di Fase 3 e controllando che i minuti fatturati restino 0; se l'account non ha accesso ai runner macOS, la pipeline va ripensata.
    IPA senza firma accettata da AltStore — xcodebuild CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY="" deve produrre un Payload che AltStore riesce a ri-firmare col profilo gratuito; da validare alla prima install reale (Fase 4).
    Scheme Xcode = campo name di app.json — verificare con xcodebuild -list -workspace ios/*.xcworkspace prima del build; un nome con spazi/lettere accentate può rompere lo scheme: preferire NOME_APP minuscolo e senza spazi.
    AltServer-Linux gira su Debian 13 — le dipendenze del README (usbmuxd, libimobiledevice, zenity) devono soddisfacibili dai pacchetti Debian; in caso di mancate release precompilate per questa distro, si compila dal sorgente o si usa l'asset AltServer-x86_64.
    expo-sensors basta per le metriche — accelerometro/giroscopio via expo-sensors, GPS e barometro inclusi; se i rate o l'accesso in background non bastano, fallback = l'app importa i CSV di phyphox/Sensor Logger invece di campionare direttamente. Decisione da prendere dopo un test su telefono (Fase 4).
    Sincronizzazione 2 telefoni sufficiente — colpi + cross-correlazione reggono per una sessione nonostante il drift ~20-50 ppm; si verifica con una sessione di prova a casa (camminata + scale) prima di portare tutto in montagna.
    Batteria al freddo — i telefoni in modalità aereo loggano per una giornata di sci con ~30-50% di consumo extra da freddo; stimato, da misurare nella sessione di prova.

Task (in ordine)

    Riempi i segnaposto (blocco in cima): NOME_APP e REPO_GITHUB — dati critici, chiedere conferma all'utente, non stimare.
    Fase 0 — Ambiente host: cat /etc/os-release, uname -m (già rilevati: Debian 13, x86_64, apt); installare Docker + sudo usermod -aG docker $USER (poi re-login o newgrp docker) + verificare docker run --rm hello-world; installare usbmuxd, libimobiledevice6, libimobiledevice-utils, gh. Azione fisica: collegare iPhone via USB → toccare «Affida» sul telefono → verificare idevice_id -l stampa l'UDID.
    Fase 1 — Scaffold del progetto: mkdir -p ~/dev && cd ~/dev; docker run --rm -v "$PWD":/out -w /out node:22-bookworm npx --yes create-expo-app@latest NOME_APP; verificare presenza package.json, app.json, package-lock.json (se manca il lockfile: docker run --rm -v "$PWD":/p -w /p node:22-bookworm npm install).
    Fase 2 — Docker con tutte le librerie: creare Dockerfile e docker-compose.yml come specificato in "L'ambiente di sviluppo"; docker compose build (5–10 min la prima volta); verificare docker compose run --rm dev node -v && java -version && sdkmanager --list_installed | head.
    Fase 3 — CI: build IPA su runner macOS: creare .github/workflows/build-ios.yml (trigger push main + workflow_dispatch, runner macos-15, pipeline della sezione env, artifact + GitHub Release); git init + .gitignore (node_modules/, .expo/, build/, Payload/) + commit iniziale; creare la repo pubblica e pushare (gh repo create REPO_GITHUB --public --source . --push; se gh non autenticato: stampare i passi di gh auth login o la creazione manuale dal browser); attendere run verde (gh run watch); se rossa: leggere i log, correggere, ri-puscare.
    Fase 4 — Deploy: dall'IPA allo schermo dell'iPhone: installare e far girare AltServer-Linux in ~/opt/altserver (asset secondo uname -m, dipendenze del README, zenity se richiesto); azioni fisiche sul telefono: installare AltStore da AltServer con Apple ID gratuito, attivare Modalità sviluppatore (riavvio), aprire in Safari l'URL della release → scaricare IPA → Condividi → AltStore → installa (telefono sulla stessa Wi-Fi del PC o via USB, AltServer attivo); verificare con idevicesyslog | grep -i NOME_APP mentre l'app gira. Bonus consigliato: unit systemd per AltServer sempre attivo (re-sign automatico prima dei 7 giorni).
    Fase 5 — Verifica finale e report: checklist di accettazione OK/FAIL, decisioni prese (distro, template, nomi, adattamenti), comandi quotidiani.
    Checkpoint (attendere conferma utente prima di continuare): (a) prima di creare la repo pubblica e pushare (Fase 3); (b) prima di ogni azione fisica sul telefono (Affida, login Apple ID, install AltStore, Modalità sviluppatore, install IPA).

Vincoli

    Host: installare SOLO Docker, git, curl, jq, gh, usbmuxd + libimobiledevice. NIENTE Node/JDK/SDK sull'host: tutto nel container.
    Repo pubblica obbligatoria (runner macOS gratis solo per pubbliche), MA zero segreti/token committati; mai mettere credenziali Apple ID nella repo o nei workflow.
    Build iOS solo su GitHub Actions: impossibili su Linux; niente acquisto di certificati enterprise (rischio revoca improvvisa).
    Deliverable = app mobile: niente full-stack web, niente build Next.js; la logica delle metriche vive in un modulo TypeScript puro dentro l'app.
    Niente nuove dipendenze fuori dallo stack scelto (React Native + Expo) senza motivazione documentata nel report.
    Dati critici mancanti (NOME_APP, REPO_GITHUB, auth gh, iPhone collegato): chiedere all'utente, non stimare.
    Se lo stesso comando fallisce 3 volte: cambiare approccio, non insistere.

Risorse e strumenti

    Sviluppo live (loop principale, nessuna build): docker compose run --rm dev npx expo start --tunnel → QR → app Expo Go dall'App Store. Se il QR punta a un IP sbagliato: decommentare REACT_NATIVE_PACKAGER_HOSTNAME=<IP_LAN> in docker-compose.yml.
    Log dal telefono: idevicesyslog | grep -i NOME_APP; screenshot: idevicescreenshot shot.png; UDID: idevice_id -l.
    CI: gh run watch; release: gh release view; creazione repo: gh repo create REPO_GITHUB --public --source . --push.
    Verifica scheme: xcodebuild -list -workspace ios/*.xcworkspace (sul runner macOS o in un log di CI).
    Riferimenti: getcarv.com/blog/how-carv-turns-your-skiing-into-data (metriche Carv); github.com/NyaMisty/AltServer-Linux; docs.expo.dev (create-expo-app, prebuild, expo-sensors); phyphox / Sensor Logger (acquisizione CSV); appleid.apple.com (password specifica per app con 2FA).

Output atteso

    Progetto Expo NOME_APP/ con Dockerfile, docker-compose.yml, .github/workflows/build-ios.yml, .gitignore.
    Repo pubblica REPO_GITHUB con run Actions verde, artifact NOME_APP-unsigned-ipa (> 1 MB) e release contenente la IPA scaricabile.
    App NOME_APP installata via AltStore sull'iPhone e avviata (icona + log in idevicesyslog).
    AltServer attivo sul PC (idealmente unit systemd per il re-sign pre-7-giorni).
    Report finale: checklist di accettazione con stato OK/FAIL per ogni criterio, decisioni prese (distro, template, nomi, eventuali adattamenti per Flutter/nativo), comandi quotidiani (sviluppo live, build iOS, log, screenshot).

Criteri di accettazione

    docker run --rm hello-world OK e idevice_id -l stampa un UDID.
    docker compose run --rm dev node -v → v22.x.
    Repo pubblica creata e pushata, run Actions verde, artifact IPA > 1 MB, IPA pubblicata su release.
    App installata e avviata sull'iPhone via AltStore.
    AltServer attivo (o servizio systemd) per il re-sign.
    Report finale consegnato con checklist, decisioni e comandi quotidiani.
