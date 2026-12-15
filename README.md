# curve

**Il tuo carving, misurato. Con l'iPhone che hai già in tasca: niente sensori da comprare, niente account, niente cloud.**

curve registra accelerometro, giroscopio (100 Hz) e GPS durante la discesa e traduce la sciata in numeri leggibili: quante curve, quanta parte hai carvato davvero, quanto scivolano gli sci, quanta inclinazione tieni, che carico spingi e che raggio disegni. Ogni metrica ha una banda verde, una spiegazione terra terra e un consiglio. E l'export della sessione può finire nelle mani di un **Coach AI** che ti dice cosa allenare.

![iOS](https://img.shields.io/badge/iOS-Expo_SDK_58-blue)
![Sensori](https://img.shields.io/badge/IMU_100_Hz_%2B_GPS-in_background-green)
![Privacy](https://img.shields.io/badge/dati_solo_sul_telefono-lightgrey)
![Stato](https://img.shields.io/badge/metriche-sperimentali-orange)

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
Carving, slip, edge, carico, raggio, durata: ogni metrica con la sua banda.
</td>
<td align="center" width="25%">
<img src="docs/screenshots/app-home.png" width="200"><br>
<b>3 · Sessioni</b><br>
Singole e unioni due gambe, con badge di qualità del segnale.
</td>
<td align="center" width="25%">
<img src="docs/screenshots/coach.png" width="200"><br>
<b>4 · Coach AI</b><br>
L'export diventa diagnosi: tre priorità, esercizi e video verificati.
</td>
</tr>
</table>

> Schermate con dati demo, ricostruite sui componenti reali (sorgenti in `docs/screenshots/`).
> Le metriche sono **sperimentali** e non validate sulla neve: servono ad allenarti, non a
> decidere della sicurezza.

## Perché curve

- **Nessun hardware nuovo.** Un iPhone in tasca sul femore, oppure due telefoni alle tibie
  per chi vuole misurare la simmetria.
- **Nessun backend.** Le sessioni restano sul telefono; esporti tu in JSON, CSV o NDJSON
  grezzo. Niente account, niente analytics.
- **Numeri che si leggono.** Banda verde = intervallo consigliato, pallino ambra = fuori
  zona, icona ⓘ = spiegazione in italiano semplice.
- **Sciata intera, anche a schermo spento.** GPS in background, pausa e ripresa, scrittura
  incrementale che recupera la sessione se l'app si chiude.

## Cosa sa fare

- **Registra a 100 Hz.** Accelerometro e giroscopio, GPS per velocità e raggio; avvisa se il
  rate scende sotto 80 Hz o i buchi superano il 5%.
- **Analizza la sciata.** Curve Sx/Dx, carving %, slip medio, edge max, carico di picco,
  raggio (con GPS), durata media, velocità; sotto, l'elenco curva per curva con `carve` o
  `skid`.
- **Suggerisce.** Incrocia le metriche e propone un intervento concreto, con tono prudente.
- **Due telefoni.** Una gamba per telefono, ruoli sinistra/destra: unisci le sessioni e leggi
  simmetria, curve abbinate, differenza di edge e rapporto di carico esterno/interno
  (~2,3:1 buon livello, ~4:1 agonistico).
- **Esporta e importa.** JSON, CSV delle curve, NDJSON grezzo; import da altri dispositivi o
  da sessioni vecchie.
- **Non perde le sessioni.** Scrive su disco mentre registra: se l'app muore, si recupera.

## Cosa non fa

- **Non è validato sulla neve.** Le soglie vengono da letteratura divulgativa e pratica
  comune: sono indicazioni per allenarsi, non verità assolute.
- **Misura la gamba, non lo sci.** Edge e carico sono stime relative; senza calibrazione del
  montaggio dipendono da come hai messo il telefono, e l'edge apparente è ~10–25° in meno di
  quello dello sci.
- **Senza GPS niente raggio né velocità**, e lo slip resta `n/d`.
- **Lo schermo spento richiede la posizione "Sempre".** Con "durante l'uso" iOS sospende i
  sensori appena blocchi il telefono.
- **Non è sull'App Store.** Si installa come development build, con firma Apple ID gratuito e
  rinnovo ogni 7 giorni (procedura senza Mac in `docs/ios-deploy.md`).
- **Non sostituisce un maestro**, e lo dice anche il Coach.

## Il Coach AI, come skill aperta

Il pezzo che trasforma i numeri in allenamento vive in
[`coach-sci`](.agents/skills/coach-sci/SKILL.md), una Agent Skill nello standard aperto
`.agents/skills/`: la legge qualsiasi agente compatibile, OpenCode compreso, che la trova
anche in `.opencode/skills/` grazie a un symlink.

Il Coach legge l'export (JSON, CSV, anche l'unione due gambe) e prima di tutto **verifica la
qualità del dato**: rate sotto 80 Hz, buchi oltre il 5%, GPS assente, meno di cinque curve.
Se i dati sono deboli lo dice, e non costruisce un piano sopra il nulla. Poi incrocia almeno
due metriche, sceglie i difetti più probabili e restituisce **al massimo tre priorità**:
ognuna con il numero che la giustifica, un esercizio dalla sua libreria (railroad tracks,
thumper turns, garland, 1000 steps) e video cercati e verificati — mai link inventati. Con
più sessioni guarda la tendenza, non solo l'ultima uscita.

Per usarla: copia la cartella nelle skills del tuo agente, esporta una sessione, allega il
file e chiedi *"analizza questa sessione"*.

## In dieci secondi

1. Monta il telefono sul femore, o due telefoni alle tibie scegliendo il ruolo.
2. *Nuova sessione*: concedi movimento e posizione "Sempre", poi blocca lo schermo.
3. Scia. Al traguardo, *Termina e salva*.
4. Leggi l'analisi, esporta, e se vuoi passala al Coach.

## Stato

iOS, Expo SDK 58, React Native 0.88, TypeScript strict, Expo Router. Build di sviluppo e
release su GitHub Actions (runner macOS); conti, firma e checklist per l'App Store in
`docs/app-store.md`. Nessun dato lascia il dispositivo.

## Sviluppo

Linux, tutto in Docker:

```bash
docker compose build
docker compose run --rm dev node -v       # >= 22.13
docker compose run --rm dev npx tsc --noEmit
docker compose run --rm dev npx expo start --tunnel
```

La development build va installata sull'iPhone (firma con `xcross`, Apple ID gratuito): Expo
Go non basta, vedi `env.md` FASE 4. Le build iOS girano solo su GitHub Actions: profilo
`release` con bundle embedded, profilo `dev` con `expo-dev-client`, artifact
`curve-unsigned-ipa-<profilo>` e IPA `release` in Releases.

Struttura: `src/app` route Expo Router, `src/engine` motore metriche in TypeScript puro,
`src/data` storage NDJSON e import/export, `src/sensors` wrapper expo-sensors, `config`
soglie, `.agents/skills` skill per agenti.

Gli screenshot si rigenerano dalle sorgenti HTML in `docs/screenshots/` (viewport 460×980,
telefono 390×844):

```bash
python3 -m http.server 8901 --directory docs/screenshots &
firefox --headless --screenshot=docs/screenshots/app-home.png --window-size=460,980 \
  http://127.0.0.1:8901/app-home.html
```

## Documenti

`test.md` specifica e piano a fasi · `env.md` ambiente host/CI · `docs/ios-deploy.md`
installazione e rinnovo su iPhone senza Mac · `docs/app-store.md` App Store e TestFlight ·
`docs/background.md` test a schermo spento · `docs/import.md` formati CSV/JSON ·
`docs/report.md` report finale, soglie e limiti · `docs/two-phones.md` modalità due telefoni.

---

*curve stima il movimento della gamba su cui sta il telefono, non la fisica dello sci. Per i
salti di livello servono neve, tecnica e un maestro in carne e ossa.*
