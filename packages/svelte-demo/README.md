# `@use-stellar/svelte` demo

A small SvelteKit app that exercises `@use-stellar/svelte` end to end on
**Stellar testnet**: connect a wallet, read the account balance, list payment
history, and send a payment. It is the Svelte counterpart of `packages/demo`
(Next.js) and `packages/vue-demo` (Vue).

## Requirements

- Node 22.12 or newer
- pnpm 9
- The [Freighter](https://www.freighter.app/) browser extension, switched to
  **testnet**

## Run it

```bash
pnpm install
pnpm --filter use-stellar build
pnpm --filter svelte-demo dev
```

Open the printed URL (http://localhost:5173 by default), click **Connect
Freighter**, and approve the connection.

Then:

1. If the account is new, click **Fund with testnet friendbot** and wait a few
   seconds, then **Refresh** on the balances panel.
2. Paste another testnet `G…` address into **Send XLM**, enter an amount, and
   submit. Sign in Freighter; the balance and payment history refresh when the
   transaction lands.

## Build

```bash
pnpm install
pnpm --filter use-stellar build   # the demo resolves use-stellar from dist/
pnpm --filter svelte-demo build
```

The app is a static build (`@sveltejs/adapter-static`): `ssr = false`, because a
browser wallet only exists on the client. Output goes to
`packages/svelte-demo/build`.

## Type check

```bash
pnpm --filter svelte-demo typecheck
```

## What is here

| Path                       | What it does                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/config.ts`        | Resolves the testnet network config and the shared query store, from `STELLAR_SVELTE_NETWORK` and the cache defaults `@use-stellar/svelte` publishes |
| `src/lib/wallet.svelte.ts` | Rune-backed wallet state: connect/disconnect through the Freighter adapter, availability probe, network-mismatch guard                               |
| `src/lib/query.svelte.ts`  | Minimal rune-based fetch state (loading/error/data, newest call wins, aborts superseded requests)                                                    |
| `src/lib/links.ts`         | Testnet explorer and friendbot URLs, asset labels, address shortening                                                                                |
| `src/lib/components/*`     | Wallet, balances, send payment, and payment history panels                                                                                           |
| `src/routes/+page.svelte`  | Wires the panels together; bumps a reload counter after a payment                                                                                    |

## Scope notes

- **Testnet only.** `src/lib/config.ts` hardcodes the network through
  `STELLAR_SVELTE_NETWORK`, and every link points at a testnet explorer or the
  testnet friendbot.
- **Interim wallet wiring.** `@use-stellar/svelte` still ships a scaffold (the
  runes land in follow-up issues), so `src/lib/wallet.svelte.ts` connects through
  the core Freighter adapter and keeps the state itself, shaped like the runes
  the adapter will expose. It is marked `TODO(svelte-07)`: when the adapter's
  runes land, that file becomes one import.
- `sendPayment` is taken from the React-free `use-stellar/core` entry and handed
  the same narrow runtime (network, wallet, query store) the React and Vue
  providers build, so this demo never imports React.
