# La Risata — American Modern

## Importazione su GitHub

Questo archivio contiene il progetto completo del sito La Risata, con il progetto applicativo nella cartella `app/`.

Per sostituire una precedente base di progetto su GitHub:
1. Scarica ed estrai tutto l'archivio.
2. Sostituisci i file del repository con il contenuto della cartella `website-4eb0ac03e353a6d09e3eb516/` (non caricare la cartella contenitore come sottocartella annidata).
3. Rimuovi dal repository i vecchi file non presenti in questo archivio prima di avviare la build.
4. Mantieni il comando di build previsto dal progetto: `cd app && bun install --frozen-lockfile && bun run build`.

Nota: il controllo UI che compare nel log precedente segnala `src/layouts/shots.tsx` e `src/layouts/studio.tsx`; questi file non fanno parte del progetto La Risata contenuto in questo archivio. Se restano nella vecchia copia del repository, vanno rimossi sostituendo la vecchia struttura, non sovrapposti ai nuovi file.
