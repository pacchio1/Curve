# curve

**Il tuo carving, misurato. Con l'iPhone che hai già in tasca: niente sensori da comprare,
niente account, niente cloud.**

curve registra accelerometro, giroscopio (100 Hz) e GPS durante la discesa e trasforma
ogni sciata in numeri che si capiscono: quante curve hai fatto, quanta parte hai
*carvato* davvero, quanto scivolano gli sci, quanta inclinazione tieni, che carico
spingi e che raggio disegni. Poi ci mette una banda verde ("qui sei a posto"), una
spiegazione terra terra per ogni metrica, suggerimenti automatici — e un vero
**Coach AI** a cui passare il file della sessione per farti dire cosa allenare.

![Piattaforma](https://img.shields.io/badge/iOS-Expo_SDK_58-blue)
![Sensori](https://img.shields.io/badge/IMU_100_Hz_%2B_GPS-in_background-green)
![Privacy](https://img.shields.io/badge/backend_assente_-_dati_solo_locali-lightgrey)
![Stato](https://img.shields.io/badge/metriche-sperimentali_non_validate-orange)

<table>
<tr>
<td align="center" width="25%">
<img src="docs/screenshots/app-record.png" width="200"><br>
<b>1 · Registra</b><br>
A schermo spento, in background: rate, buchi, batteria e GPS sotto controllo.
</td>
<td align="center" width="25%">
<img src="docs/screenshots/app-session.png" width="200"><br>
<b>2 · Analisi</b><br>
Carving, slip, edge, carico, raggio e durata: ogni curva con la sua banda consigliata.
</td>
<td align="center" width="25%">
<img src="docs/screenshots/app-home.png" width="200"><br>
<b>3 · Sessioni</b><br>
Le singole e le unioni due gambe, con badge di qualità (niente buchi = segnale pulito).
</td>
<td align="center" width="25%">
<img src="docs/screenshots/coach.png" width="200"><br>
<b>4 · Coach AI</b><br>
L'export JSON diventa una diagnosi in chat: max 3 priorità, esercizi e video verificati.
</td>
</tr>
</table>

> Schermate illustrative con dati demo, fedeli all'interfaccia reale (sorgenti:
> `docs/screenshots/*.html`). Le metriche sono **sperimentali** e non validate sulla neve:
> usale per allenarti, non per decisioni di sicurezza.

## Perché curve, in 30 secondi

- **Zero hardware nuovo.** Basta un iPhone in tasca sul femore (configurazione standard)
  o, per i maniaci della simmetria, due iPhone fissati alle tibie.
- **Zero account, zero backend.** Le sessioni vivono solo sul telefono; esporti tu quando
  vuoi (JSON, CSV, dati grezzi NDJSON). Niente analytics, niente telemetria.
- **Numeri che parlano umano.** Banda verde = intervallo consigliato, pallino ambra =
  fuori zona, icona ⓘ = spiegazione in italiano semplice. Le soglie sono in
  `config/thresholds.json` e `src/engine/ranges.ts`, senza magia nera.
- **Schermo spento, sciata intera.** Registrazione in background con GPS, pausa/riprendi,
  salvataggio incrementale anti-crash e recupero delle sessioni interrotte.
- **Un Coach che legge i tuoi dati.** La skill aperta `coach-sci` (vedi sotto) trasforma
  l'export in diagnosi, esercizi mirati e piano per la prossima uscita.

## Cosa sa fare

- **Registra a 100 Hz con GPS in background.** Accelerometro + giroscopio a 100 Hz target,
  GPS per velocità e raggio; avvisi live se il rate scende sotto 80 Hz o i buchi superano
  il 5%; countdown di 3 secondi prima della partenza.
- **Analisi completa della sciata.** Numero curve Sx/Dx, carving %, slip medio, edge max,
  carico di picco, raggio medio (GPS), durata media curva, velocità in movimento e qualità
  del dato (rate/buchi). Sotto: l'elenco curva per curva (edge, slip, carico, raggio,
  `carve` o `skid`).
- **Suggerimenti automatici.** L'app incrocia le metriche e ti dice terra terra cosa
  provare (es. slip alto → "prendi lo spigolo prima, all'ingresso"), con tono prudente.
- **Modalità due telefoni (la killer feature).** Un telefono per gamba con ruolo
  sinistra/destra: importi l'altra gamba, unisci le sessioni e ottieni simmetria vera —
  curve abbinate, direzione concorde, differenza di edge tra le gambe e rapporto di
  carico esterno/interno (~2,3:1 buon livello, ~4:1 da agonista).
- **Export e import ovunque.** Esporta JSON (con riepilogo e metriche), CSV delle curve o
  NDJSON grezzo; importa CSV/JSON da altri dispositivi o sessioni precedenti.
- **Crash-proof.** Scrive su disco a intervalli durante la registrazione: se l'app si
  chiude a forza, la sessione si recupera invece di sparire.

## Cosa NON fa (la parte onesta)

Vendere bene non vuol dire promettere miracoli. curve è un esperimento serio, non un
certificato:

- **Non è validato sulla neve.** Soglie e bande vengono da letteratura divulgativa e
  pratica comune, non da misure su questo setup. Indicazioni per allenarsi, non verità
  assoluta — e meno che mai consigli di sicurezza.
- **Misura la gamba, non lo sci.** Il telefono sta sul femore o sulla tibia: edge e carico
  sono *stime relative* (l'edge apparente è ~10–25° in meno di quello dello sci) e senza
  calibrazione del montaggio dipendono da come hai messo il telefono.
- **Senza GPS, niente raggio e velocità** (e slip `n/d`). Le metriche IMU da sole non
  bastano a dire quanto sei largo o veloce.
- **Schermo spento richiede il permesso posizione "Sempre".** Con "durante l'uso" iOS
  sospende i sensori appena blocchi il telefono e il segnale si buca.
- **Non è (ancora) sull'App Store.** Si installa con development build (firma con Apple
  ID gratuito, rinnovo ogni 7 giorni — senza Mac, è documentato tutto in
  `docs/ios-deploy.md`). Le build girano su GitHub Actions (runner macOS).
- **Non sostituisce un maestro.** Per errori grossi, livelli o dubbi di sicurezza serve
  una lezione di persona. Anche il Coach lo dice, sempre.
- **Camminate = curve finte.** In tasca mentre cammini produce falsi positivi: servono
  cambi di direzione netti, almeno 5 curve e qualità del segnale buona per giudizi seri.

## Il Coach AI: una skill aperta per qualsiasi agente

In questa repo vive anche il pezzo che trasforma i numeri in allenamento:
[`.agents/skills/coach-sci/`](.agents/skills/coach-sci/SKILL.md) — una **Agent Skill**
nello standard aperto (cartella `.agents/skills/`), leggibile da qualsiasi agente
compatibile, OpenCode incluso (che lo trova anche in `.opencode/skills/` grazie a un
link simbolico alla cartella canonica).

Come lavora il Coach:

1. **Legge l'export** della sessione (JSON, CSV, anche l'unione `merged-legs` due gambe).
2. **Controlla prima la qualità del dato** (rate sotto 80 Hz, buchi oltre il 5%, GPS
   assente, meno di 5 curve): se i dati sono deboli, lo dice e non allena su dati
   inaffidabili.
3. **Diagnosi terra terra**: incrocia almeno due metriche per volta (mai una sola) e sceglie
   i difetti più probabili e coerenti — niente liste di dieci problemi vaghi.
4. **Max 3 priorità**, ognuna con cosa vedono i numeri, esercizio mirato (dalla sua
   libreria di esercizi: *railroad tracks*, *thumper turns*, garland, 1000 steps…) e
   video di tecnica **cercati e verificati** — mai link inventati.
5. **Confronta tra sessioni**: guarda la tendenza (migliori o peggiori?) non solo l'ultima
   uscita.

Per usarlo: copia `.agents/skills/coach-sci/` nella cartella skills del tuo agente
preferito, esporta una sessione dall'app, allega il file e chiedi
*"analizza questa sessione"*. Fine. (E se vuoi i video, chiediglieli: li cerca davvero.)

## Come funziona, in 10 secondi

1. **Monta il telefono**: in tasca sul femore (standard) oppure due telefoni alle tibie,
   uno per gamba, scegliendo il ruolo (sinistra/destra).
2. **Premi "Nuova sessione"**, concedi movimento e posizione "Sempre", aspetti il countdown
   e blocchi lo schermo.
3. **Sciai.** Al traguardo: *Termina e salva*.
4. **Leggi l'analisi**, esporta JSON/CSV e — se vuoi il piano di allenamento — passalo al Coach.

## Stato e requisiti

- **Piattaforma:** iOS (iPhone con accelerometro, giroscopio e GPS), build di sviluppo e
  release via GitHub Actions. Stack: Expo SDK 58, React Native 0.88, TypeScript strict,
  Expo Router.
- **Privacy:** nessun backend, nessun account, nessun dato inviato (`EXPO_NO_TELEMETRY=1`).
  Tutto resta sul dispositivo finché non esporti tu un file.
- **Verso l'App Store:** conti, firma di distribuzione, metadati e checklist sono già
  mappati in [`docs/app-store.md`](docs/app-store.md).

## Per chi sviluppa (o vuole provarlo dal codice)

Sviluppo su host Linux, tutto in Docker:

```bash
docker compose build                      # toolchain: Node 22, JDK 17, Android SDK
docker compose run --rm dev node -v       # >= 22.13
docker compose run --rm dev npx tsc --noEmit
docker compose run --rm dev npx expo start --tunnel   # development build sull'iPhone
```

La development build va installata sull'iPhone (firma e install con `xcross`, Apple ID
gratuito): non basta Expo Go. Vedi `env.md` FASE 4.

Build iOS (solo GitHub Actions, runner macOS — non su Linux):

- workflow: `.github/workflows/build-ios.yml`
- profilo `release`: build `Release` con bundle JS embedded, parte senza PC/Metro
- profilo `dev`: build `Debug` con `expo-dev-client`, carica da Metro
- artifact: `curve-unsigned-ipa-<profilo>`; la IPA `release` va anche in GitHub Releases

Rigenerare gli screenshot del README: le sorgenti sono `docs/screenshots/*.html`
(viewport 460×980, telefono 390×844). Esempio con Firefox headless:

```bash
python3 -m http.server 8901 --directory docs/screenshots &
firefox --headless --screenshot=docs/screenshots/app-home.png \
  --window-size=460,980 http://127.0.0.1:8901/app-home.html
```

Struttura:

```
src/app/        route Expo Router (schermate)
src/engine/     motore metriche: TypeScript puro, testabile senza telefono
src/data/       storage NDJSON, parser CSV/JSON, export
src/sensors/    wrapper expo-sensors / location
config/         soglie di default (thresholds.json)
.agents/skills/ skill aperte per agenti (coach-sci: il Coach AI)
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

---

*curve è un progetto sperimentale: le metriche stimano il movimento della gamba su cui sta
il telefono, non la fisica dello sci. Sciare bene resta una questione di neve, tecnica e —
per i salti di livello — di un maestro in carne e ossa.*
