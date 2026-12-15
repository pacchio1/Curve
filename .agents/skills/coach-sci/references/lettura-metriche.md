# Lettura delle metriche

Riferimenti della UI (`src/engine/ranges.ts`). Bande indicative, non validate
sulla neve: il telefono sta sulla gamba, non sullo sci.

| Metrica | Buono | Da guardare |
| --- | --- | --- |
| Velocità media | 20–40 km/h ricreativo | molto bassa: poco flusso, curve "a pendolo" |
| Raggio medio | 8–12 corto, 15–25 medio, 25–45 GS | raggio sempre corto o sempre lungo: non sai variare |
| Durata curva | 1,2–3,5 s | cortissima: curve spezzate; lunghissima: si trascina |
| Carico picco | 1,1–2,5 g | < 1,1: curva passiva; > 3: impatto/entrata brusca |
| Slip medio | 0–5° | 5–10° discreto; > 10° gli sci scivolano di lato |
| Edge max | 30–60° | < 30: poca inclinazione; alto con slip alto: inclini ma non tieni |
| Carving | 60–100% | < 40%: più derapata che taglio |
| Rate | 90–110 Hz | < 80 Hz: metriche meno affidabili |
| Buchi | 0–5% | > 5%: dati mancanti, giudizio debole |

## Combinazioni e cause probabili

- **Slip alto + carving basso**: gli sci scivolano di lato. Cause tipiche: presa
  di spigolo tardiva, sci piatti all'ingresso, peso sullo sci interno, corpo
  dietro gli sci.
- **Edge basso**: poca inclinazione. Spesso è paura/velocità bassa o posizione
  troppo eretta; a volte sci troppo larghi per il livello.
- **Edge alto + slip alto**: inclini molto ma lo spigolo non regge. Spesso il
  peso è all'interno o il bacino è arretrato.
- **Carico basso**: curva passiva, non comprimi. Manca l'estensione all'ingresso
  e la flessione in uscita.
- **Carico altissimo + vibrazione alta**: entrata brusca o gambe rigide; lo sci
  "sbatte" invece di scorrere.
- **Durata corta + raggio corto + rate ok**: curve a zig-zag; spesso è fretta di
  cambiare, non finisci la curva.
- **Sx/Dx molto sbilanciato** (numero curve o carico): gamba dominante; quasi
  sempre la curva a sinistra o a destra è "di comodo".
- **Simmetria edge (due telefoni) > 5°**: una gamba inclina più dell'altra.
- **Carico esterno/interno < 1,5:1**: poco peso sullo sci esterno.

## Da non fare

- Non diagnosticare da una sola metrica: incrocia sempre almeno due.
- Non usare slip/carving quando slip è `n/d` (senza GPS/heading): dillo.
- Non dare giudizi con meno di 5 curve o con qualità bassa.
