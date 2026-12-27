# @use-stellar/svelte

Svelte 5 runes for the Stellar network, built on [`use-stellar`](https://www.npmjs.com/package/use-stellar).

The adapter is a thin layer over the React-free `use-stellar/core` entry (query store, fetchers, actions, wallet connection, errors), exactly as [`@use-stellar/vue`](../vue) is. React is never loaded. Examples use testnet only.

## Installation

```bash
npm install @use-stellar/svelte use-stellar svelte
```

`use-stellar` and `svelte` (5.40 or later) are peer dependencies. The package ships rune modules (`*.svelte.js`) that your app's Svelte toolchain compiles, as SvelteKit and `vite-plugin-svelte` do for any Svelte library.

## Quick start

Create the runtime once, in the root layout. Every component below it reads the same network, cache and wallet.

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import { setStellarContext } from "@use-stellar/svelte"

  let { children } = $props()

  setStellarContext({ network: "testnet", autoConnect: true })
</script>

{@render children()}
```

```svelte
<!-- src/routes/+page.svelte -->
<script lang="ts">
  import { useSendPayment, useWallet } from "@use-stellar/svelte"

  const wallet = useWallet()
  const payment = useSendPayment()
</script>

{#if wallet.connected}
  <p>{wallet.address}</p>
  <button
    disabled={payment.loading}
    onclick={() => payment.send({ to: "G…", amount: "10", asset: "XLM" })}
  >
    Send 10 XLM
  </button>
  {#if payment.error}<p>{payment.error.message}</p>{/if}
{:else}
  <button onclick={() => wallet.connect("freighter")}>Connect Freighter</button>
{/if}
```

Read fields from the returned object (`wallet.address`, `payment.loading`). Destructuring them copies the current value and loses reactivity.

## API

| API                             | What it does                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setStellarContext(options)`    | Creates the runtime for this component and its children. Options: `network`, `networkConfig`, `queryConfig`, `transactionTimeout`, `autoConnect`.                 |
| `getStellarRuntime()`           | The runtime from the nearest `setStellarContext`. Throws a clear error when there is none.                                                                        |
| `createStellarRuntime(options)` | A runtime outside any component, for tests and code that owns it.                                                                                                 |
| `useBalance(options)`           | One asset's balance (`asset`, default XLM) and every balance: `balance`, `balances`, `loading`, `error`, `refetch()`. `address` defaults to the connected wallet. |
| `useAccount(options)`           | The account record: `account`, `loading`, `error`, `isStale`, `refetch()`. Shares one request with `useBalance` for the same address.                             |
| `useAccountExists(options)`     | Whether an address is funded: `exists`, `reason` (`exists`, `not_funded`, `invalid_format`, `idle`), `loading`, `error`.                                          |
| `useWallet()`                   | `address`, `connected`, `connecting`, `walletName`, `error`, `state`, `availableWallets`, `connect(id)`, `disconnect()`.                                          |
| `useSendPayment()`              | `send(options)`, `loading`, `error`, `result`, `reset()`.                                                                                                         |
| `useAddTrustline()`             | `addTrustline(options)`, `loading`, `error`, `result`, `reset()`.                                                                                                 |
| `usePathPayment()`              | `pathPayment(options)`, `loading`, `error`, `result`, `reset()`.                                                                                                  |
| `useSorobanContract(options)`   | Simulates a read-only contract call: `data`, `loading`, `error`, `refetch()`.                                                                                     |
| `useContractEvents(options)`    | Polls contract events: `events`, `latestLedger`, `loading`, `error`, `clear()`.                                                                                   |

Read APIs take a value or a function. Pass a function to make the inputs reactive:

```svelte
<script lang="ts">
  import { Address } from "@stellar/stellar-sdk"
  import { useSorobanContract } from "@use-stellar/svelte"

  let { contractId, owner } = $props()
  // Arguments are ScVals (or a contract `spec` converts native values): a bare
  // string could be a Symbol, a String or an Address.
  const balance = useSorobanContract<bigint>(() => ({
    contractId,
    method: "balance",
    args: [new Address(owner).toScVal()],
  }))
</script>
```

The write APIs leave documented state: success sets `result`; a `TX_TIMEOUT` leaves `result` as `{ status: "pending", hash }` for you to poll; a rejected submission leaves `{ status: "failed", hash }` and the mapped `error`. A refusal in the wallet sets `error.code` to `WALLET_REQUEST_REJECTED`. A successful submit invalidates the cached data of the accounts involved, so mounted reads refetch.

## SvelteKit and server rendering

SvelteKit renders pages on the server, and module-level state on the server is shared by every request. A runtime created at module scope would leak one user's wallet and cached data into another user's page. So:

- Call `setStellarContext()` in `src/routes/+layout.svelte` (or another component), never at the top level of a `.ts` or `.svelte.ts` module. Each request then renders with its own runtime.
- Nothing network- or wallet-shaped runs during server rendering. Queries, event polling, wallet detection and `autoConnect` start in effects, which only run in the browser. A server render shows the idle state (`loading: false`, `data: null`, disconnected) and the browser fills it in after hydration.
- `connect()` on the server sets an error instead of calling the wallet.

`test/server/ssr.test.ts` renders a page using every API through `svelte/server` and checks there is no network call, no wallet call and no state shared between concurrent renders.

## Development

```bash
pnpm --filter @use-stellar/svelte build        # svelte-package: ESM + .d.ts into dist/
pnpm --filter @use-stellar/svelte test         # vitest: client (jsdom) and server (svelte/server) projects
pnpm --filter @use-stellar/svelte typecheck    # svelte-check
pnpm --filter @use-stellar/svelte test:package # packs, compiles the rune modules, loads them without React
pnpm --filter @use-stellar/svelte size         # run after build
```

The build uses [`@sveltejs/package`](https://svelte.dev/docs/kit/packaging), which turns `.svelte.ts` files into `.svelte.js` and emits type declarations. Tests live in `test/`, outside `src/`, so they are never packaged. Relative imports inside `src/` need an explicit `.js` extension, because the output is native ESM.

## License

Apache-2.0
