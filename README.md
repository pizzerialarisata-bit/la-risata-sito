# La Risata â sito web

Il progetto applicativo si trova nella cartella `app/`.

## Avvio locale
1. Installare Bun.
2. Aprire un terminale nella cartella `app/`.
3. Eseguire `bun install --frozen-lockfile`.
4. Eseguire `bun run dev`.

## Pubblicazione Cloudflare
Seguire la guida `app/CLOUDFLARE-DEPLOY.md`. Prima del deploy occorre creare il database D1 e aggiornare il relativo ID in `app/wrangler.jsonc`, poi configurare i segreti delle prenotazioni.

Non modificare DNS o dominio di produzione prima del collaudo del Worker.
