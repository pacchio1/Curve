# Pubblicare `curve` su App Store (e TestFlight)

Documento operativo per passare dal sideload gratuito (7 giorni) alla distribuzione
pubblica su App Store. Scritto per essere eseguito da un agente: ogni passo indica chi
deve agire (**UTENTE** = serve una persona, **AGENTE** = comandi eseguibili qui).

- Riferimenti verificati: Expo SDK 58, `eas-cli` corrente, App Store Connect (dicembre 2026).
- Documenti collegati: [`ios-deploy.md`](ios-deploy.md) per il sideload, `env.md` FASE 3/4.
- **Non mettere mai** nel repo: `.p8`, `.p12`, `.mobileprovision`, password Apple,
  `~/.config/xcross/*`, `credentials.json` di EAS.

---

## 0. I due binari, in breve

| | Sideload gratuito (oggi) | App Store (questo documento) |
|---|---|---|
| Costo | 0 | **99 $/anno** (Apple Developer Program) |
| Firma | certificato di sviluppo, **7 giorni** | Apple Distribution, **1 anno** |
| Installazione | `xcross install` via USB | download dall'App Store / TestFlight |
| Limiti | 3 app, 10 App ID/settimana, no TestFlight | nessun limite pratico, build illimitate |
| Review Apple | no | sì (App Review), più Beta Review per TestFlight esterno |
| Utenti | solo il tuo iPhone | chiunque, per paese |
| Capability | molte richiedono account a pagamento (push, associated domains, App Groups) | tutte |

Il codice dell'app **non cambia**: cambiano firma, provisioning, metadati e processo.
Il motore metriche e l'uso locale dei dati restano identici.

---

## 1. Prerequisiti (una volta sola)

**UTENTE**
1. Iscriversi ad **Apple Developer Program** (99 $/anno) con lo stesso Apple ID
   (`<email>`), da `developer.apple.com/programs`. Serve: 18+, documento, carta.
   Per un'organizzazione serve anche il **D-U-N-S number**; per un progetto personale
   conviene il profilo **Individual** (il seller name sarà il tuo nome).
2. Attivare il 2FA sull'account (obbligatorio).
3. Accettare i nuovi accordi in App Store Connect → *Business* (senza, le build non si
   possono inviare).

**AGENTE** (verifica)
```bash
cd /home/mark/git/curve
npx eas-cli@latest --version
npx eas-cli@latest whoami     # dopo `eas login` dell'utente
```

Nota: `eas` richiede un account Expo gratuito (separato da Apple), usato solo come
orchestratore di build/firma. In alternativa si può fare tutto con GitHub Actions +
certificati (sezione 5B), ma EAS riduce di molto gli errori di firma.

---

## 2. Identificativi e App Store Connect

**UTENTE** in [App Store Connect](https://appstoreconnect.apple.com):
1. *Apps* → **+** → *New App*.
2. Platform **iOS**, Name `curve` (se è occupato: `curve — carving tracker`),
   Primary language **Italian** (o English), Bundle ID **`com.pacchio1.curve`**,
   SKU arbitrario (es. `curve-001`), User Access Full.
3. Annotare l'**Apple ID** dell'app (un numero): è l'`ascAppId` per `eas submit`.
4. Annotare il **Team ID** (10 caratteri) da *Membership details*.

Se il bundle ID non compare nel menu a tendina: *Certificates, Identifiers & Profiles* →
**Identifiers** → **+** → App ID → *App* → bundle `com.pacchio1.curve`, poi abilitare le
capability che servono (per ora: nessuna speciale; il background location è un
`UIBackgroundModes` in Info.plist, non un'entitlement).

> Attenzione al bundle id: con il team gratuito xcross ha registrato
> `XCR-XXXX.com.pacchio1.curve` per non collidere. Per l'App Store serve l'id **esatto**
> `com.pacchio1.curve` registrato nel team a pagamento. Se esiste già (creato dal team
> gratuito), va bene: è lo stesso account dopo l'upgrade.

---

## 3. Firma di distribuzione

Con account a pagamento ci sono due strade.

### 3A. EAS Build + EAS Submit (consigliata)

**UTENTE** al primo giro (interattivo, gestisce certificati e profili):
```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure          # crea eas.json
npx eas-cli@latest credentials -p ios       # genera Apple Distribution + profilo App Store
```
Scegliere *production* → *Set up a new build* → lasciare che EAS generi certificato e
provisioning. Non serve un Mac: EAS compila su macOS in cloud.

Poi, per ogni release:
```bash
npx eas-cli@latest build -p ios --profile production
npx eas-cli@latest submit -p ios --profile production
```

`eas.json` minimo da committare:
```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "production": {
      "distribution": "store",
      "autoIncrement": true
    }
  },
  "submit": {
    "production": {
      "ios": { "ascAppId": "<apple-id-numerico-dell-app>" }
    }
  }
}
```

`autoIncrement: true` incrementa `buildNumber` a ogni build: **App Store Connect rifiuta
due upload con lo stesso build number**.

### 3B. GitHub Actions + certificato proprio

Serve: certificato **Apple Distribution** esportato in `.p12` (con password), provisioning
profile **App Store** `.mobileprovision`, e una **App Store Connect API key** (Issuer ID,
Key ID, file `.p8`). Metterli in GitHub Secrets:

| Secret | Contenuto |
|---|---|
| `IOS_DIST_CERT_P12` | `.p12` in base64 (`base64 -w0 cert.p12`) |
| `IOS_DIST_CERT_PASSWORD` | password del `.p12` |
| `IOS_PROVISIONING_PROFILE` | `.mobileprovision` in base64 |
| `ASC_KEY_ID` / `ASC_ISSUER_ID` / `ASC_PRIVATE_KEY` | API key App Store Connect |

Nel workflow: importare il certificato in un keychain temporaneo, installare il profilo in
`~/Library/MobileDevice/Provisioning Profiles`, poi
`xcodebuild archive` + `-exportArchive` con `method: app-store-connect`, infine upload con
`eas submit` (anche da Linux) o con lo strumento di upload di Apple. **Non** usare la
password Apple in CI: solo API key.

> La pipeline attuale (`build-ios.yml`) produce IPA **non firmate**: va lasciata com'è per
> il sideload. La pubblicazione App Store è un secondo workflow separato, così un errore di
> firma non blocca le build di sviluppo.

---

## 4. Contenuti obbligatori in App Store Connect

**UTENTE** (i testi si possono preparare prima; l'agente può generare bozze):

| Campo | Cosa mettere per `curve` |
|---|---|
| Nome / sottotitolo | `curve` / `Analisi del carving con l'iPhone` |
| Categoria | **Sports** (secondaria: Health & Fitness) |
| Età | 4+ (nessun contenuto sensibile) |
| Descrizione | cosa misura, come si monta il telefono, limiti espliciti |
| Keyword | carving, sci, sci, curve, inclinazione, IMU, sport |
| Support URL | pagina pubblica (basta un README pubblico o GitHub Pages) |
| Privacy Policy URL | **obbligatoria**; deve dire che i dati restano sul dispositivo |
| Screenshot | almeno il set richiesto da App Store Connect per iPhone (6.9"); l'app non supporta iPad |
| Icona | 1024×1024 PNG **senza trasparenza** (già in `assets/images/icon.png`) |
| Note per la review | spiegare che servono sensori fisici e GPS, come provarla |
| Export compliance | l'app usa solo HTTPS di sistema → generalmente esente; rispondere al questionario |

**Dati e privacy (App Privacy)**: con l'architettura attuale (tutto locale, nessun
backend) la risposta corretta è **“Data Not Collected”**. Se in futuro si aggiungesse
sync cloud o analytics, va aggiornata insieme al codice. La `PrivacyInfo.xcprivacy` è
generata dagli SDK Expo/RN: verificare che ci sia nell'archivio (`Payload/*.app/PrivacyInfo.xcprivacy`).

---

## 5. TestFlight prima della review

1. Dopo l'upload la build compare in App Store Connect → **TestFlight** (processing 10–15 min).
2. **Internal testing**: fino a 100 utenti del team, nessuna review, disponibile subito.
3. **External testing**: fino a 10.000 tester, richiede **Beta App Review** sul primo build.
4. Installare TestFlight sull'iPhone, accettare l'invito, provare la build **senza** Metro
   e **senza** PC. È qui che si scoprono i problemi di `expo-dev-client` rimasto attivo,
   permessi, background location.

Checklist prima di ogni invio:
- [ ] `expo-dev-client` **assente** dalle dipendenze di produzione (o escluso dal profilo).
- [ ] Nessun menu di sviluppo, nessun URL di Metro hardcoded.
- [ ] `version` e `buildNumber` incrementati.
- [ ] Icona senza alpha, nessun placeholder.
- [ ] Stringhe permessi in italiano **e** inglese, chiare sul perché.
- [ ] L'app parte su un device pulito (senza build precedenti installate).
- [ ] Nessun crash nei primi 5 minuti di uso (TestFlight mostra i crash).

---

## 6. App Review: i punti su cui `curve` verrà guardata

Non è una checklist ufficiale, sono i rischi reali per questa app:

1. **Background location** (linea guida sui background modes). Va motivato: la
   registrazione continua durante la discesa con schermo spento è la funzione principale.
   Preparare note di review + video di 30 s che mostra il flusso e l'indicatore di
   localizzazione attiva. Se la funzione non è ancora implementata, **non dichiararla**
   nella descrizione: si aggiunge in una versione successiva.
2. **Permessi poco chiari**: `NSMotionUsageDescription`, `NSLocationWhenInUse/Always`
   devono spiegare l'uso in modo concreto, non “per migliorare l'esperienza”.
3. **Claim di salute/sicurezza**: niente “previene infortuni”, “misura la pressione”,
   “consigli medici”. Le metriche sono **sperimentali**: scriverlo in descrizione e in app.
4. **Minimum functionality**: l'app deve fare qualcosa di completo già alla prima
   release (registrare, salvare, mostrare metriche, esportare). Una schermata “Test
   sensori” da sola verrebbe rifiutata.
5. **Dati degli utenti**: nessun account → nessuna cancellazione account richiesta.
   Se si aggiunge un login, serve il flusso di eliminazione account in-app.
6. **Hardware richiesto**: l'app non funziona su Simulator. Nelle note di review spiegare
   come testarla (device fisico) e fornire eventualmente una modalità demo con dati
   sintetici, così il revisore vede le metriche senza sci.

---

## 7. Dopo la pubblicazione

- **Aggiornamenti**: `eas build -p ios --profile production` → `eas submit` → nuova
  versione in TestFlight → *Submit for Review*. Stesso flusso, senza rifare nulla.
- **Rinnovo programma** (99 $/anno): se scade, l'app viene rimossa dalla vendita.
- **Crash e recensioni**: controllare App Store Connect → *Crashes* e *Ratings*.
- **Versioning**: `version` = marketing (0.1.0 → 1.0.0 quando è stabile);
  `buildNumber` = intero incrementale, gestito da `autoIncrement`.
- **Rollback**: non esiste; si pubblica una nuova build corretta (la precedente resta
  scaricabile per chi l'ha già? no: si può solo avanzare).

---

## 8. Alternative alla App Store (contesto UE)

- **Marketplace alternativi UE** (DMA): richiedono comunque il Developer Program a
  pagamento, notarization Apple e regole proprie; utili solo per distribuzione fuori
  dall'App Store, non semplificano nulla per questo progetto.
- **TestFlight pubblico** non esiste: o test interno/esterno, o App Store.
- **Ad Hoc** (100 device/anno): richiede account a pagamento e UDID registrati; utile per
  beta chiuse senza review, non per distribuire.
- **Enterprise**: solo organizzazioni con requisiti specifici, revoca facile, da evitare.

---

## 9. Differenze rispetto al flusso attuale (riepilogo pratico)

| Operazione | Oggi (gratis) | Con account a pagamento |
|---|---|---|
| Build IPA | GitHub Actions, `CODE_SIGNING_ALLOWED=NO` | EAS cloud o Actions con certificato |
| Firma | `xcross install` (Apple Development, 7 gg) | Apple Distribution, 1 anno, automatica in build |
| Install | USB | App Store / TestFlight |
| Scadenza | rinnovo manuale ogni 7 giorni | nessuna (solo rinnovo annuale programma) |
| Numero build | irrilevante | deve crescere a ogni upload |
| Capability | limitate | tutte (push, associated domains, App Groups) |
| Review | nessuna | App Review + Beta Review (test esterni) |

---

## 10. Checklist “pronto per l'App Store”

- [ ] Developer Program attivo, accordi firmati, team ID e `ascAppId` annotati.
- [ ] App ID `com.pacchio1.curve` registrato nel team a pagamento.
- [ ] `eas.json` con profilo `production` (`distribution: store`, `autoIncrement`).
- [ ] Certificato Apple Distribution + provisioning App Store creati (EAS o manuale).
- [ ] `expo-dev-client` fuori dalla build di produzione; bundle JS embedded.
- [ ] Privacy policy pubblica + App Privacy “Data Not Collected”.
- [ ] Icona 1024 senza alpha, screenshot, descrizione, keyword, categoria Sports.
- [ ] Stringhe permessi localizzate e oneste; note di review con istruzioni hardware.
- [ ] TestFlight interno provato su device pulito, senza Metro.
- [ ] Nessun segreto nel repo; nessun `.p8`/`.p12` committato.
- [ ] Crash-free nei test; metriche marcate come sperimentali.
