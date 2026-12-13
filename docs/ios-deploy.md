# Deploy e rinnovo su iPhone (senza Mac)

Procedura operativa per firmare, installare e **rinnovare** l'app `curve` su iPhone con un
Apple ID gratuito, da questo PC Linux. Scritta per essere eseguita da un agente senza
chiedere nulla, tranne i tre passaggi in cui serve la mano dell'utente (segnalati con
**AZIONE UTENTE**).

- Ultima verifica: **2026-12-13**, iPhone 15 Pro (iOS 27.2.1), xcross 2.3.0.
- Regola d'oro: **niente password, niente UDID, niente email nel repo**. Questo file usa
  segnaposto (`<email>`, `<udid>`).

---

## 1. Modello mentale (leggi prima di agire)

| Pezzo | Dove gira | Cosa fa |
|---|---|---|
| GitHub Actions (`xcode-27`) | cloud macOS | compila e produce una **IPA non firmata** (artifact + release) |
| `xcross` | questo PC | parla con Apple, ottiene certificato + provisioning, **firma** l'IPA e la installa via USB |
| Modalità sviluppatore + certificato fidato | iPhone | sbloccano l'esecuzione di app firmate con certificato di sviluppo |
| Apple ID gratuito | account utente | certificato valido **7 giorni**, max **3 app** installate, **10 App ID**/settimana |

Conseguenze pratiche:

- La CI **non** sa nulla dell'Apple ID: non ci sono segreti nel workflow, e va bene così.
- Il rinnovo **non richiede una nuova build**: si rifirma la stessa IPA (o una più recente).
- Ogni 7 giorni l'icona smette di aprirsi: è la scadenza, non un bug.
- `AltServer`/`AltStore`/`SideStore` **non sono un'alternativa**: Apple rifiuta le identità
  anisette dei server v3 (errori `-36607` e `-80045`). Non riprovarli.

---

## 2. Prerequisiti (verifica in 10 secondi)

```bash
command -v xcross pymobiledevice3 idevice_id gh docker
xcross --version                      # atteso: 2.x
pymobiledevice3 version               # atteso: 9+ (qui 11.76.0)
pymobiledevice3 usbmux list           # deve elencare l'iPhone
systemctl is-active usbmuxd           # atteso: active
```

Se manca qualcosa, ricostruisci così (una volta sola):

```bash
# xcross in ~/.local/bin (nessun sudo)
curl -fsSL https://raw.githubusercontent.com/arxdeus/xcross/main/install.sh \
  | INSTALL_DIR="$HOME/.local/bin" sh

# pymobiledevice3 su Python >= 3.13, esposto nel PATH
python3 -m venv ~/.local/share/pymd3
~/.local/share/pymd3/bin/pip install pymobiledevice3
ln -sf ~/.local/share/pymd3/bin/pymobiledevice3 ~/.local/bin/pymobiledevice3
```

`xcross` serve **solo** per firmare/installare: non richiede Swift né l'SDK iOS. Swift e
`Xcode.xip` servono solo per compilare in locale, cosa che qui non facciamo.

---

## 3. Login Apple (solo la prima volta, o dopo `xcross auth clean`)

**AZIONE UTENTE** — richiede password e codice 2FA, quindi va lanciato in un terminale
interattivo dell'utente, non da un agente:

```bash
xcross auth --apple-id <email>
```

- Chiede: avviso sull'anisette (endpoint `https://mac-ani.jkcoxson.com`), password,
  codice a 6 cifre.
- Salva la sessione in `~/.config/xcross/grandslam-session.json` e il team scelto.
- Non serve rifarlo a ogni install: la sessione resta valida (rifai il login se compare
  `No saved Apple ID session`).

Se l'account viene bloccato dopo troppi tentativi: sblocco da `iforgot.apple.com`, poi
ripetere. Non insistere più di 3 volte con la stessa password.

---

## 4. Ottenere l'IPA

### Release (uso reale, bundle embedded, funziona senza PC)

```bash
cd /home/mark/git/curve
gh release list --limit 3
gh release download <tag> -p 'curve-unsigned-release.ipa' -O ~/curve-builds/<tag>/curve-unsigned-release.ipa
```

Il tag è `build-<sha7>`; la release più recente è quella giusta.

### Dev build (carica da Metro, per sviluppare)

```bash
gh workflow run build-ios.yml -f profile=dev
gh run watch                        # attendere verde (~13 min)
gh run download <run-id> -n curve-unsigned-ipa-dev -D ~/curve-builds/dev
```

La IPA dev **non** parte senza Metro: serve solo al loop di sviluppo.

### Build nuova (solo se è cambiato il codice)

```bash
git push origin main                # trigger automatico profilo release
gh run watch                        # ~13 min; se rosso: gh run view <id> --log-failed
```

---

## 5. Firmare e installare / rinnovare

**AZIONE UTENTE**: telefono collegato via USB, sbloccato, «Affida» accettato.
Il resto lo può fare l'agente:

```bash
xcross install ~/curve-builds/<tag>/curve-unsigned-release.ipa --no-launch
```

- `--no-launch` evita il tunnel CoreDevice (che vuole `sudo`): l'app si apre dall'icona.
- Tempo: ~10 s. **Non** serve la password Apple (sessione salvata).
- Al primo install su un team nuovo, xcross registra un App ID **prefissato**
  (`XCR-XXXX.com.pacchio1.curve`). Va bene; per l'id esatto:
  `XCROSS_BUNDLE_ID=original xcross install ...` (consuma un App ID del limite
  settimanale, quindi non farlo per abitudine).

Verifica oggettiva dell'installazione (senza toccare il telefono):

```bash
pymobiledevice3 apps list | grep -i curve
ideviceinfo -k ProductVersion
```

---

## 6. Cosa dire all'utente dopo l'install

Sempre, nell'ordine, solo se non l'ha già fatto:

1. **Modalità sviluppatore**: Impostazioni → Privacy e sicurezza → Modalità sviluppatore →
   ON → **riavvio** (obbligatorio). Se la voce non c'è, riavvia e ricontrolla.
2. **Autorizzare il certificato**: Impostazioni → Generali → VPN e gestione dispositivi →
   `Apple Development: <email>` → Autorizza. Serve quando l'app si chiude subito dopo
   l'apertura.
3. Aprire `curve` e verificare la schermata attesa.
4. **Scadenza 7 giorni**: l'app smetterà di aprirsi; per rinnovarla basta rilanciare il
   comando del punto 5 (stessa IPA, 30 s). Nessun server da tenere acceso.

---

## 7. Cadenza consigliata

| Quando | Cosa |
|---|---|
| ogni modifica di codice | `git push` → release nuova (~13 min) |
| sviluppo UI/logica | Metro + IPA **dev** (`npx expo start --tunnel`), ricarica in secondi |
| ogni 5–6 giorni | `xcross install` dell'ultima release (rinnovo, evita la scadenza a metà test) |
| dopo `xcross auth clean` o cambio Apple ID | rifare `xcross auth` (**AZIONE UTENTE**) |

Nota: il limite di 10 App ID/settimana non si consuma rifirmando lo stesso bundle id;
si consuma registrando App ID nuovi (es. passare a `XCROSS_BUNDLE_ID=original`).

---

## 8. Troubleshooting (errori reali, con causa)

| Messaggio | Causa | Rimedio |
|---|---|---|
| `Unable to sign you in to your Apple Account ... (-36607)` | AltServer-Linux 2022 + anisette rifiutata | non usare AltServer; usare `xcross auth` + `xcross install` |
| `-80045 This action cannot be completed at this time` | identità anisette Android/v3 bloccata da Apple | idem; endpoint macOS (`mac-ani.jkcoxson.com`) o self-host `omnisette-server` |
| `developer mode required` sull'iPhone | iOS 16+ richiede Modalità sviluppatore per certificati di sviluppo | punto 6.1 + riavvio |
| App si apre e si chiude subito | certificato non fidato | punto 6.2 |
| `pymobiledevice3 is required but was not found` | CLI non nel PATH | rifare il symlink del punto 2 |
| `No device found` / `Unable to connect` | cavo, telefono bloccato, `usbmuxd` | `idevice_id -l`, `systemctl restart usbmuxd`, «Affida» |
| `The maximum number of apps for free development profiles has been reached` | 3 app installate con lo stesso Apple ID | eliminare un'app firmata dallo stesso account |
| `Account locked` / `Sign in failed` | troppi tentativi | sblocco su `iforgot.apple.com` |
| IPA installata ma log vuoto | app non avviata | `idevicesyslog \| grep -i curve` durante l'avvio |
| `xcodebuild -list` mostra `boost` come scheme | scheme delle pod | filtrare lo scheme uguale al nome del `.xcodeproj` (già nel workflow) |

Se un rimedio non funziona **3 volte**, fermarsi e riportare: non bruciare l'Apple ID con
tentativi a ripetizione.

---

## 9. Cose da NON fare

- Non mettere nel repo: Apple ID, password, UDID, IPA firmate, `~/.config/xcross/*`.
- Non usare `sudo` per `xcross`/`pymobiledevice3` se non richiesto dal tunnel: i file in
  `$HOME` devono restare dell'utente.
- Non downgradare Expo SDK per far passare la CI: se `xcode-27` manca, fermarsi e
  proporre il fallback documentato.
- Non presentare una build **Debug/dev** come deliverable: quella che va in montagna è la
  **release** con bundle embedded.
- Non dichiarare "rinnovato" senza `pymobiledevice3 apps list` e un avvio riuscito.

---

## 10. Stato noto su questo PC (aggiornare quando cambia)

| Voce | Valore al 2026-12-13 |
|---|---|
| `xcross` | 2.3.0 in `~/.local/bin/xcross` (installato con `INSTALL_DIR=$HOME/.local/bin`) |
| `pymobiledevice3` | 11.76.0, venv `~/.local/share/pymd3`, symlink in `~/.local/bin` |
| Sessione Apple | salvata (`~/.config/xcross/grandslam-session.json`), team free |
| App installata | `XCR-S2PR4QG8UP.com.pacchio1.curve` (App ID prefissato da xcross) |
| Firma | `Apple Development: <email>` — certificato autorizzato, Modalità sviluppatore ON |
| IPA di riferimento | `$HOME/curve-builds/<tag>/curve-unsigned-release.ipa` |
| `AltServer` | presente in `~/opt/altserver/` ma **inutilizzabile** (anisette rifiutata) |

