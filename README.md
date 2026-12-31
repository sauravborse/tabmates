# Tabmates

Shared USD expenses with guest access, admin approval, equal and exact splits, and recipient-confirmed repayments.

## Run locally

Use Node.js 24. No package installation is needed.

```sh
npm run build
node test.mjs
npm run dev
```

Open http://localhost:4173. The development database is in memory and resets on restart. Use separate browser profiles to simulate friends. Rebuild and restart after changes.

## Hosting

The build produces a Worker at `dist/server/index.js`. Production uses a D1 binding named `DB` with the schema in `drizzle/`. Only deploy behind a trusted gateway that strips any client-supplied `oai-authenticated-user-*` headers. The local server is for development only.

Guest membership depends on a key in browser storage. Clearing site data can lose access. The app records repayments without transferring money.
