# @use-stellar/vue

Vue 3 composables for the Stellar network, built on [`use-stellar`](https://www.npmjs.com/package/use-stellar).

The composables return Vue refs and clean up with their effect scope. Everything underneath — Horizon and Soroban fetchers, transaction building, fee policy, error codes, the query cache — is the same React-free code the React hooks use, imported from `use-stellar/core`. React is never loaded.

## Installation

```bash
npm install @use-stellar/vue use-stellar vue
```

`use-stellar` and `vue` (3.3 or later) are peer dependencies: your app has one copy of each, shared with anything else that uses them.

Install the SDK of the wallet you will sign with, exactly as for the React package — for example `npm install @stellar/freighter-api`. See [Supported wallets](https://github.com/RaceeyXo/use-stellar/tree/main/packages/core#supported-wallets).

## Quick start

Install the plugin once. It defaults to testnet.

```ts
// main.ts
import { createApp } from "vue"
import { createStellarPlugin } from "@use-stellar/vue"
import App from "./App.vue"

createApp(App)
  .use(createStellarPlugin({ network: "testnet" }))
  .mount("#app")
```

Then use the composables in any component:

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useBalance } from "@use-stellar/vue"

const address = ref("G...")
const { balance, loading, error } = useBalance({ address })
</script>

<template>
  <p v-if="loading">Loading…</p>
  <p v-else-if="error">{{ error.message }}</p>
  <p v-else>{{ balance }} XLM</p>
</template>
```

Every option accepts a plain value, a ref, or a getter, and changes are picked up reactively.

### Plugin options

| Option                           | Default                                  | Description                                                                                                         |
| -------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `network`                        | `"testnet"`                              | `"testnet"`, `"mainnet"` or `"futurenet"`.                                                                          |
| `networkConfig`                  | —                                        | Override `horizonUrl`, `sorobanUrl` or `networkPassphrase` for that network.                                        |
| `queryConfig`                    | `{ staleTime: 30_000, gcTime: 300_000 }` | Cache timings in milliseconds, shared by every composable.                                                          |
| `walletAddress`                  | `null`                                   | The address read composables default to when given none.                                                            |
| `transactionTimeout`             | `30`                                     | Positive integer seconds that write transactions remain valid while signing.                                        |
| `queryConfig.refetchOnFocus`     | `true`                                   | Refetch stale active queries when the page becomes visible.                                                         |
| `queryConfig.refetchOnReconnect` | `true`                                   | Refetch stale active queries when connectivity returns.                                                             |
| Option                           | Default                                  | Description                                                                                                         |
| ---------------                  | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `network`                        | `"testnet"`                              | `"testnet"`, `"mainnet"` or `"futurenet"`.                                                                          |
| `networkConfig`                  | —                                        | Override `horizonUrl`, `sorobanUrl` or `networkPassphrase` for that network.                                        |
| `queryConfig`                    | `{ staleTime: 30_000, gcTime: 300_000 }` | Cache timings in milliseconds, shared by every composable.                                                          |
| `autoConnect`                    | `false`                                  | Boolean or `{ enabled: boolean, storage?: "local" \| "session" }`; silently restore a saved session in the browser. |
| `walletAddress`                  | `null`                                   | The address read composables default to when given none.                                                            |

### Restore a wallet on reload

Enable silent restoration when installing the plugin:

```ts
createApp(App)
  .use(createStellarPlugin({ network: "testnet", autoConnect: true }))
  .mount("#app")

// Choose sessionStorage instead of the default localStorage:
createStellarPlugin({ network: "testnet", autoConnect: { enabled: true, storage: "session" } })
```

The default is disabled. Restoration starts after the runtime is provided in the browser; SSR never reads storage or calls wallet adapters. Plain Vue and Nuxt use the same installation and restoration code. Nuxt awaits restoration; plain Vue provides the runtime immediately so components can render while it finishes.

Read `useStellarRuntime().wallet.connecting` to show a restoring indicator instead of a Connect button. It becomes true before asynchronous work begins and resets on success, missing sessions or errors. The connected wallet and `walletAddress` update together. A manual connection or disconnect takes precedence over an older restore.

Register your wallet adapter before installing the plugin. Reconnection happens only when it is available and `canAutoConnect(network)` allows it. When silent reconnect is unavailable, the previous wallet name and address are remembered without opening a permission prompt. Sessions for a different chain are also remembered without connecting. Storage and adapter errors leave the app disconnected and usable; there is no fallback that prompts the user.

With `autoConnect` enabled, `useWallet().connect()` saves the session it opens (the wallet identifier, never the address or any signing material), and `disconnect()` removes it, so an explicit logout is not restored on the next reload. Without `autoConnect`, nothing is written to storage.

## Composables

### Reading

```ts
// XLM, or any asset with `asset: { code, issuer }`
const { balance, balances, loading, error, refetch } = useBalance({ address })

// Claimable balances; defaults to the runtime's wallet address
const { balances } = useClaimableBalance({ address })

// Paginated payments
const { payments, hasNext, fetchNext } = usePayments({ address, limit: 20 })

// The same, filtered on Horizon by direction and asset
const { payments: received } = usePaymentHistory({ address, direction: "incoming" })

// Testnet Friendbot funding
const { fund } = useFriendBot()
await fund(address.value)

// SEP-10 anchor authentication
const { authenticate } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
const jwt = await authenticate()

// Read-only Soroban contract call, simulated
const { data } = useSorobanContract<number>({ contractId: "C...", method: "get_count" })

// Poll a contract's events
const { events, latestLedger } = useContractEvents({ contractIds: ["C..."] })
```

Requests are deduplicated and cached per app: two components asking for the same account share one request. `useBalance` accepts `maxRetries` (default 3) for rate limits.

### Writing

```ts
const { send, loading, error, result } = useSendPayment()
await send({ to: "G...", asset: "XLM", amount: "10" })

const { addTrustline } = useAddTrustline()
await addTrustline({ asset: { code: "USDC", issuer: "G..." } })

const { pathPayment } = usePathPayment()
await pathPayment({
  mode: "strictSend",
  destination: "G...",
  sendAsset: "XLM",
  sendAmount: "100",
  destAsset: { code: "USDC", issuer: "G..." },
  destMin: "24.75",
})
```

Validation, fee policy, the network check, signing and cache invalidation are the core actions the React hooks use, so behaviour and error codes are identical.

### Connecting a wallet

`useWallet` connects, disconnects and lists the wallets installed in the browser. Every component that calls it shares one connection, and the read and write composables follow it: the write composables sign with the connected wallet, and the read composables default to its address.

```vue
<script setup lang="ts">
import { useWallet } from "@use-stellar/vue"

const { address, connected, connecting, error, availableWallets, connect, disconnect } = useWallet()
</script>

<template>
  <button v-if="connected" @click="disconnect">Disconnect {{ address }}</button>
  <template v-else>
    <button
      v-for="wallet in availableWallets"
      :key="wallet.type"
      :disabled="connecting"
      @click="connect(wallet.type)"
    >
      Connect {{ wallet.name }}
    </button>
  </template>
  <p v-if="error" role="alert">{{ error.message }}</p>
</template>
```

`use-stellar/core` registers no browser wallets itself, so register each wallet you offer once, at startup:

```ts
import { freighterAdapter, registerWalletAdapter } from "use-stellar/core"

registerWalletAdapter(freighterAdapter, { override: true })
```

`freighterAdapter` and `rabetAdapter` are exported from `use-stellar/core`, `createWalletConnectAdapter` creates a WalletConnect adapter, and any object implementing the `WalletAdapter` contract works. A refused connection sets `error` with the code `WALLET_REQUEST_REJECTED`. See [useWallet](https://github.com/RaceeyXo/use-stellar/blob/dev/docs/vue/use-wallet.md) for the full API.

## Nuxt

A Nuxt module is included. It installs the runtime and, on the client, can restore the previous wallet session:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@use-stellar/vue/nuxt"],
  runtimeConfig: {
    public: {
      stellar: {
        network: "testnet",
        autoConnect: true, // or { enabled: true, storage: "session" }
      },
    },
  },
})
```

The settings are read from `runtimeConfig.public.stellar`, so they can also come from environment variables in the usual Nuxt way. The module types that key, so a misspelled setting such as `netwrok` is a type error in `nuxt.config.ts`.

Every composable is auto-imported, so components can call `useBalance()` without importing it. The list comes from the package's exports, so new composables are picked up automatically. To keep imports explicit, turn it off:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@use-stellar/vue/nuxt"],
  stellar: { autoImports: false },
})
```

Session restore never prompts: it reconnects only when the wallet allows a silent reconnect, and otherwise just remembers which wallet was used. Nothing is fetched during server rendering.

## Testing

`@use-stellar/vue/test-utils` gives a composable a runtime without mounting a component:

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useBalance } from "@use-stellar/vue"

const harness = createStellarTestHarness({ network: "testnet" })
const { balance } = harness.run(() => useBalance({ address: "G..." }))

// ...assert...

harness.dispose() // tears down every watcher created inside run()
```

Mock `@stellar/stellar-sdk`'s `Horizon.Server` in tests rather than calling the network.

## Errors

Every `error` ref holds a typed `StellarError` with a stable `code` (`ACCOUNT_NOT_FOUND`, `RATE_LIMITED`, `WALLET_NOT_CONNECTED`, `TX_TIMEOUT`, …) and a readable `message` — the same codes as the React package. See the [error-code table](https://github.com/RaceeyXo/use-stellar/tree/main/packages/core#error-codes).

## License

[Apache-2.0](https://github.com/RaceeyXo/use-stellar/blob/main/LICENSE)
