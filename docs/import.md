# Import ed export

Tutto avviene sul telefono: nessun upload, nessun account. L'import serve per
riportare in `curve` dati registrati fuori dall'app (Sensor Logger, phyphox) o
un JSON esportato da `curve` stessa.

## Formati accettati

### CSV (due file o un file con entrambi i sensori)

L'import CSV richiede **accelerometro** e **giroscopio**:

- Sensor Logger: esporta `Accelerometer` e `Gyroscope` in due CSV separati e
  importali entrambi (il nome del file decide il canale quando le colonne sono
  `x,y,z` generiche).
- phyphox: un solo CSV con entrambi i sensori (es. `Linear Acceleration` e
  `Gyroscope`) va bene.

Nella schermata **Importa** si possono correggere le colonne (tempo e x/y/z per
ogni canale) e le unità:

| Dato | Unità accettate | Default |
|---|---|---|
| accelerazione | `g` (gravità inclusa) o `m/s²` | dedotta dal modulo mediano |
| giroscopio | `rad/s` o `°/s` | `rad/s` |
| tempo | secondi, millisecondi, microsecondi | dedotta dal passo mediano |

L'accelerazione deve **includere la gravità**: a riposo il modulo deve essere
~1 g (o ~9,8 m/s²). Se importi un file di "linear acceleration"/"user
acceleration" (gravità già rimossa) l'atteggiamento e le metriche derivate sono
errati: la schermata lo segnala quando il modulo mediano è troppo basso.

I due file vengono allineati sul tempo: se i timestamp coincidono si accoppiano
direttamente, altrimenti il giroscopio viene interpolato sui tempi
dell'accelerometro (scarto massimo 0.2 s).

Nota: un CSV non contiene il GPS. Le metriche che lo richiedono (raggio, e lo
slip stimato dalla direzione di moto) restano "non disponibili" o usano la
stima solo-IMU, meno affidabile. Per avere il GPS serve registrare con l'app.

### JSON

Il JSON esportato da `curve` (schema 1) viene reimportato con il suo riepilogo
e l'elenco curve. Non contiene i campioni grezzi: la sessione reimportata
mostra le metriche esportate, non ricalcolate.

## Export (dalla schermata di una sessione)

- **Sessione JSON** (`curve-<id>.json`): schema versionato con meta, riepilogo,
  curve e soglie usate. È il formato del round-trip e del futuro merge a due
  telefoni.
- **Curve CSV** (`curve-<id>-curve.csv`): una riga per curva con tutte le
  metriche.
- **Dati grezzi NDJSON**: `raw.ndjson` (e `gps.ndjson` se presente), per analisi
  offline.

## Verifica

Con i file di una sessione reale (5 minuti, 100 Hz): importare il CSV esportato
dai dati grezzi deve produrre metriche coerenti con quelle calcolate dalla
sessione originale. I test unitari del round-trip JSON sono in
`src/data/__tests__/import-test.ts`.
