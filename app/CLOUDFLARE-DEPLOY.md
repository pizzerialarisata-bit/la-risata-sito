# La Risata â GitHub e Cloudflare

Questo progetto Ã¨ una app TanStack Start con rendering server-side su Cloudflare Workers e asset statici su Workers Assets.

## Requisiti
- Bun (versione compatibile con `bun.lock`)
- Account Cloudflare con Workers e D1 abilitati
- Database D1 creato nel proprio account

## 1. Installazione e controlli
Dalla cartella `app/`:

```bash
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run build
```

## 2. Collegare D1
Creare un database D1 chiamato `la-risata-bookings` dalla dashboard Cloudflare oppure con:

```bash
npx wrangler d1 create la-risata-bookings
```

Copiare il `database_id` restituito dentro `app/wrangler.jsonc`, sostituendo `00000000-0000-0000-0000-000000000000`.

Applicare le migrazioni:

```bash
npx wrangler d1 migrations apply la-risata-bookings --remote
```

## 3. Segreti prenotazioni
Impostare due segreti Worker, senza inserirli nei file Git:

```bash
npx wrangler secret put BOOKING_ADMIN_PASSWORD
npx wrangler secret put BOOKING_SESSION_SECRET
```

Usare una password amministratore robusta e un valore casuale di almeno 32 caratteri per `BOOKING_SESSION_SECRET`.

## 4. Build e deploy
Dalla cartella `app/`:

```bash
bun run build
npx wrangler deploy
```

Prima di associare il dominio principale, verificare il Worker sul suo indirizzo `workers.dev` e provare homepage, asset, API prenotazioni e pannello `/booking/admin`.

## Importante
- Non associare o spostare il dominio di produzione finchÃ© il collaudo non Ã¨ superato.
- Il pannello prenotazioni non funziona finchÃ© D1 e i due segreti non sono configurati.
- Il progetto include le API di prenotazione e le migrazioni SQL, ma l'invio di una conferma WhatsApp automatica non Ã¨ implementato.
- Il file `wrangler.jsonc` contiene un segnaposto per il database ID: va sostituito con quello del tuo account Cloudflare.
