# Registrazione in background (Fase 2)

Documento operativo per decidere **come** `curve` registra i sensori con lo schermo spento.
La decisione è bloccante (checkpoint `d` di `test.md`): finché non c'è un test reale,
non si costruisce il resto come se funzionasse.

- Codice coinvolto: `src/sensors/recorder.ts`, `src/sensors/background-location.ts`,
  `src/data/session-store.ts`, schermata `src/app/record.tsx`.
- Dati: `sessions/<id>/raw.ndjson` (IMU) e `gps.ndjson` (posizione), più `meta.json`
  con rate, buchi e riepilogo.

---

## 1. Cosa fa l'app oggi (B1)

1. La schermata **Registra** chiede i permessi: movimento (`NSMotionUsageDescription`) e
   posizione. Se concedi **“Sempre”**, avvia anche gli aggiornamenti di posizione in
   background (`expo-location` + `expo-task-manager`, `UIBackgroundModes: location`).
2. `expo-sensors` legge accelerometro e giroscopio a **100 Hz** e accoda i campioni.
3. Ogni ~5 s (o 500 campioni) i campioni vengono scritti in append su `raw.ndjson`:
   se l'app viene chiusa a forza, quanto già scritto resta.
4. La schermata mostra **rate effettivo**, campioni, **% di buchi**, batteria e stato GPS.
   Un rate < 80 Hz o buchi > 5% fanno comparire un avviso.
5. `meta.json` nasce con `status: "recording"`; alla fine diventa `"complete"`. Se l'app
   muore durante la registrazione, alla riapertura la home la marca `"interrupted"`.

L'ipotesi B1 è che il task di posizione tenga vivo il processo JS abbastanza da
continuare a ricevere i callback dei sensori. **Non è garantito**: per questo si misura.

---

## 2. Protocollo di test (5 minuti, una volta)

Preparazione:

1. Installa la build aggiornata (release IPA da CI, vedi `docs/ios-deploy.md`).
2. Ricarica il telefono al 100% o annota la batteria di partenza.
3. Impostazioni → Privacy → Localizzazione → `curve` → **Sempre** (e “Posizione precise”
   attive). Se hai concesso solo “Durante l'uso”, l'app lo dice nella schermata.

Test:

1. Apri `curve` → **Nuova sessione** → **Inizia registrazione**.
2. Controlla che nella card ci sia **GPS: attivo in background**. Se dice “spento”, il permesso
   è “Durante l’uso”: l'app blocca l'avvio e propone di aprire le Impostazioni. **Non forzare
   il test**: senza GPS il risultato non è B1.
3. Concedi il permesso “Sempre” (Impostazioni → Privacy → Localizzazione → `curve`).
4. Aspetta 2–3 secondi che il rate si stabilizzi (~100 Hz), poi **blocca lo schermo** con il
   tasto laterale.
5. Cammina o muoviti per **5 minuti** con il telefono in tasca/mano. Non stare fermo:
   iOS può sospendere gli aggiornamenti di posizione quando non c'è movimento.
6. Sblocca, riapri l'app e premi **Termina e salva**.
7. Annota: durata, rate medio, % buchi, batteria finale, e cosa dice la card “Sessione
   salvata”.

Ripeti una seconda volta **fermo** (telefono sul tavolo, schermo spento, 5 minuti): serve
a distinguere “i sensori si fermano” da “iOS ferma la posizione perché non ti muovi”.

### 2.1 Primo tentativo (14/12): non valido

Primo test eseguito con posizione “Durante l’uso” (GPS spento):

| Durata | Rate | Campioni | Buchi | Batteria |
|---|---|---|---|---|
| 8:00 | 16 Hz | 7864 | 83.3% | 40% |

I campioni arrivano a raffiche quando il sistema ridà CPU all'app: è il comportamento
atteso **senza** background mode. Il test **non dice nulla su B1** e va ripetuto con
“Sempre”. Per questo la schermata ora impedisce di partire senza GPS attivo (o chiede
esplicitamente di registrare “solo a schermo acceso”).

---

### 2.2 Test valido (14/12): **B1 funziona**

Secondo test, posizione **“Sempre”**, schermo bloccato, 5 minuti camminando:

| Durata | Rate | Campioni | Buchi | GPS |
|---|---|---|---|---|
| 5:00 | 100 Hz | 30 011 | **0,0%** | attivo (106 fix) |

Dati verificati sui file della sessione (`raw.ndjson`, `gps.ndjson`):

- `dt` tra campioni: media 10,0 ms, **massimo 20 ms**, nessun intervallo > 30 ms;
- GPS: 106 fix in 321 s (~0,33 Hz), 70 posizioni distinte, velocità massima 3,17 m/s
  (camminata reale), intervallo massimo tra fix 33 s.

Conclusione: **la strategia B1 è sufficiente**. Il task di posizione tiene vivo il
runtime e `expo-sensors` continua a consegnare campioni a 100 Hz anche a schermo spento;
non serve il modulo nativo CoreMotion per l'MVP.

Limite da tenere presente: iOS raggruppa gli aggiornamenti di posizione, quindi il GPS
non è a 1 Hz ma a ~0,3 Hz con pause fino a 30 s. Per raggio e velocità:
usare la mediana per curva, marcare `quality: "low"` quando nell'intorno della curva ci
sono meno di 3 fix, e non usare il GPS per lo slip live.

Batteria: la schermata mostra il livello letto all'avvio (40%); per il consumo reale
confrontare la percentuale di sistema prima/dopo (39% → 39% nel test, trascurabile su
5 minuti).

Decisione registrata: **B1** (nessun modulo nativo, niente Sensor Logger come via
principale). L'import CSV resta utile come funzione di supporto (Fase 4).

## 3. Come leggere il risultato

| Osservazione | Significato | Decisione |
|---|---|---|
| rate ≈ 100 Hz, buchi < 5% per 5 min | B1 regge | **B1**: nessun modulo nativo |
| rate alto ma buchi 20–40% | i callback arrivano a raffiche quando il task GPS risveglia l'app | B1 instabile: valutare B2 o accettare buchi marcati `quality: "low"` |
| rate crolla a 0 dopo il blocco, riprende solo alla riapertura | `expo-sensors` viene sospeso | **B2**: modulo nativo `CoreMotion` |
| rate 0 anche a schermo acceso | permessi movimento negati, o sviluppo con Metro attivo | controlla permessi/log, non è un problema di background |
| buchi solo nella prova “fermo” | iOS sospende la posizione senza movimento | nel test reale (sci) non è un problema; documentarlo |

Soglie di accettazione B1: **≥ 80 Hz effettivi e buchi < 5% per 5 minuti** con schermo
spento. Se non si raggiungono, B1 non è la strada.

---

## 4. Se B1 non regge: opzioni

- **B2 — modulo nativo** (`CoreMotion` a 100 Hz su coda dedicata, `CMMotionManager`,
  scrittura su file): più lavoro, richiede prebuild e manutenzione, ma è l'unica via per
  essere indipendenti dal ciclo JS. Accettabile solo per sideload: è un uso “da App Store”
  discutibile (background mode + sensori continui).
- **A — Sensor Logger + import CSV**: zero codice di registrazione, ma l'utente deve
  usare due app e importare il file. Cambia l'esperienza: **chiedere conferma** prima di
  costruirla come unica via.
- **Ibrido**: B1 in foreground + Sensor Logger quando serve lo schermo spento, con import
  nella stessa app. Da proporre solo se B1 è instabile ma l'import serve comunque (Fase 4).

---

## 5. Cosa riportare all'agente

Dopo il test, riporta (bastano i numeri della schermata):

- durata, rate medio, % buchi, campioni;
- batteria prima/dopo;
- schermo spento sì/no, fermo o in movimento;
- eventuale messaggio di errore o crash.

Con questi dati l'agente aggiorna `test.md` (decisione B1/B2/A), `docs/ios-deploy.md`
(stato noto) e il report finale. **Niente mock**: se il test non è stato fatto, lo stato
resta “da verificare”.
