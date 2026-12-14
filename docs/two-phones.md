# Due telefoni (una gamba per telefono)

Configurazione **avanzata**: un iPhone per gamba (fissati alle tibie, o in tasca) per
ridurre i falsi positivi e misurare la simmetria. La configurazione standard resta
**un telefono in tasca sul femore**.

## Perché due telefoni

Con un solo telefono il carico e l'inclinazione sono quelli di una gamba sola. Con due:

- **simmetria**: differenza di edge tra gamba sinistra e destra all'apice (ottimo < 2°,
  buono < 5°);
- **distribuzione del carico**: rapporto esterno/interno (~2,3:1 buon livello, ~4:1
  avanzato);
- **accordo sulla direzione**: se le due gambe sentono la stessa curva, i falsi
  positivi (una curva rilevata da una gamba sola) calano.

## Come si registra

1. Su ogni telefono: **Nuova sessione** → scegli **Gamba sinistra** o **Gamba destra**.
2. Avvia i due telefoni nello stesso momento (pochi secondi di differenza vanno
   bene). I timestamp sono epoch, quindi l'allineamento usa l'orologio degli iPhone
   (sincronizzato via rete).
3. Sciata, schermo bloccato come al solito, poi **Termina e salva** su entrambi.

## Come si unisce

1. Esporta il JSON dal telefono 2 (o copia la sessione via USB).
2. Apri la sessione sul telefono 1 → **Unisci con l'altra gamba**.
3. Se hai il JSON a portata di mano, usa **Importa sessione altra gamba (JSON)**
   nella schermata di unione (o la sezione **Importa** della sessione): la sessione
   importata appare subito tra i candidati.
4. Indica quale gamba è il telefono corrente (Sinistra/Destra) e scegli la
   registrazione dell'altra gamba (la più vicina nel tempo è in cima).
5. Leggi il risultato: % curve abbinate, direzione concorde, differenza edge,
   carico esterno/interno.
6. **Esporta unione (JSON)** per conservare il risultato o analizzarlo offline.

Se una delle due sessioni è stata importata da JSON (senza campioni grezzi), l'unione
usa le curve salvate nel riepilogo.

## Allineamento e limiti

- Le curve vengono abbinate per tempo assoluto dell'apice, tolleranza 0,7 s.
- Se gli orologi dei due telefoni non coincidono l'abbinamento cala: controlla che
  entrambi abbiano data/ora automatiche.
- Il ruolo si può indicare sia in registrazione sia nella schermata di unione: se
  inverti sinistra/destra, il rapporto esterno/interno si ribalta (l'app lo segnala
  con "ruoli invertiti").
- Edge e carico restano stime della gamba, non dello sci, e le soglie non sono
  validate sulla neve.
