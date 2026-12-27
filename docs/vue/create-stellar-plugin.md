# createStellarPlugin

Installs the Stellar runtime on a Vue app: the resolved network configuration plus one query cache that every composable shares.

## Installation

```bash
npm install @use-stellar/vue @stellar/stellar-sdk vue
```

## Import

```ts
import { createStellarPlugin, useStellarRuntime } from "@use-stellar/vue"
```

## Basic usage

```ts
import { createApp } from "vue"
import { createStellarPlugin } from "@use-stellar/vue"
import App from "./App.vue"

createApp(App)
  .use(createStellarPlugin({ network: "testnet" }))
  .mount("#app")
```

Install the plugin before mounting. Every composable in the package throws if no plugin is installed.

## Parameters

`createStellarPlugin(options?)` takes one optional object:

| Parameter       | Type                                                     | Required | Default       | Description                                                                       |
| --------------- | -------------------------------------------------------- | -------- | ------------- | --------------------------------------------------------------------------------- |
| `network`       | `"testnet" \| "mainnet" \| "futurenet"`                  | No       | `"testnet"`   | The network every composable reads and writes on.                                 |
| `networkConfig` | `Partial<{ horizonUrl; sorobanUrl; networkPassphrase }>` | No       | Built-in URLs | Overrides the endpoints for `network`. A field left out keeps its built-in value. |
| `queryConfig`   | `QueryConfig`                                            | No       | See below     | Cache settings shared by every composable.                                        |
| `walletAddress` | `string \| null`                                         | No       | `null`        | An initial wallet address, for example a restored client session.                 |

### `QueryConfig`

| Field       | Type     | Default          | Description                                                 |
| ----------- | -------- | ---------------- | ----------------------------------------------------------- |
| `staleTime` | `number` | `30000` (30 s)   | How long, in milliseconds, cached data counts as fresh.     |
| `gcTime`    | `number` | `300000` (5 min) | How long an entry is kept after its last subscriber leaves. |

## Return values

`createStellarPlugin` returns a Vue plugin: an object with an `install(app)` method. Installing it provides a `StellarRuntime`, which `useStellarRuntime()` returns:

| Property           | Type                                                  | Description                                                                                                                                                      |
| ------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `network`          | `StellarNetwork`                                      | The active network. Read-only and reactive.                                                                                                                      |
| `networkConfig`    | `NetworkConfig`                                       | The resolved `horizonUrl`, `sorobanUrl` and `networkPassphrase`. Read-only and reactive.                                                                         |
| `switchNetwork`    | `(network, config?) => void`                          | Moves the running app to another network. See [`useNetwork`](./use-network.md).                                                                                  |
| `queryStore`       | `QueryStore`                                          | The one cache per app, shared by every composable.                                                                                                               |
| `wallet`           | `Readonly<WalletState>`                               | The wallet connection the write composables sign with. Reactive and frozen: read it in a template or `computed` and it updates on connect and disconnect.        |
| `setWallet`        | `(wallet, options?) => Readonly<WalletState>`         | The only way to change the wallet. Stores a frozen copy and returns it. `walletAddress` follows the new wallet unless you pass `{ preserveWatchAddress: true }`. |
| `walletAddress`    | `Ref<string \| null>`                                 | The address read composables use when given none: the watch address if one is set, otherwise the wallet's address.                                               |
| `setWalletAddress` | `(address: string \| null) => void`                   | Sets a watch address for read composables without changing the signer. `setWallet` clears it.                                                                    |
| `connect`          | `(wallet?: WalletType) => Promise<void>`              | Connects a registered wallet and stores the result through `setWallet`. [`useWallet`](./use-wallet.md) wraps it.                                                 |
| `disconnect`       | `() => void`                                          | Clears the wallet and the saved session.                                                                                                                         |
| `autoConnect`      | `{ enabled: boolean; storage: "local" \| "session" }` | The plugin's `autoConnect` option with its defaults filled in.                                                                                                   |

## Examples

### Example 1 - the common case

```ts
import { createApp } from "vue"
import { createStellarPlugin } from "@use-stellar/vue"
import App from "./App.vue"

createApp(App).use(createStellarPlugin()).mount("#app")
```

### Example 2 - custom endpoints and a shorter cache

```ts
import { createApp } from "vue"
import { createStellarPlugin } from "@use-stellar/vue"
import App from "./App.vue"

createApp(App)
  .use(
    createStellarPlugin({
      network: "testnet",
      networkConfig: { horizonUrl: "https://my-horizon.example.com" },
      queryConfig: { staleTime: 10_000 },
    })
  )
  .mount("#app")
```

### Example 3 - reading the runtime in a component

```vue
<script setup lang="ts">
import { useStellarRuntime } from "@use-stellar/vue"

const runtime = useStellarRuntime()
</script>

<template>
  <p>Network: {{ runtime.network }}</p>
  <p>Horizon: {{ runtime.networkConfig.horizonUrl }}</p>
</template>
```

## TypeScript

```ts
interface StellarPluginOptions {
  network?: StellarNetwork
  networkConfig?: Partial<Pick<NetworkConfig, "horizonUrl" | "sorobanUrl" | "networkPassphrase">>
  queryConfig?: QueryConfig
  walletAddress?: string | null
}

interface StellarRuntime {
  readonly network: StellarNetwork
  readonly networkConfig: NetworkConfig
  switchNetwork: (
    network: StellarNetwork,
    config?: Partial<Pick<NetworkConfig, "horizonUrl" | "sorobanUrl" | "networkPassphrase">>
  ) => void
  queryStore: QueryStore
  readonly wallet: Readonly<WalletState>
  setWallet: (
    wallet: WalletState,
    options?: { preserveWatchAddress?: boolean }
  ) => Readonly<WalletState>
  walletAddress: Ref<string | null>
  setWalletAddress: (address: string | null) => void
  readonly autoConnect: { readonly enabled: boolean; readonly storage: "local" | "session" }
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
}
```

## Common errors

| Error                                                                           | Cause                                                        | Fix                                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `@use-stellar/vue: no plugin installed. Call app.use(createStellarPlugin())...` | A composable ran outside an app the plugin was installed on. | Call `app.use(createStellarPlugin())` first, and call composables during component setup. |

## Notes

- The runtime is built once per `app.use()` call, so each app gets its own cache.
- `wallet` is reactive: a template or `computed` that reads `runtime.wallet` updates when `setWallet` replaces it. It is frozen, so assigning to it or its fields does nothing; call `setWallet`. Write composables read the current wallet when they run, not the one present at setup.
- `createStellarRuntime(options)` builds the same runtime without installing it. It is what the plugin and the test harness use.
- Nuxt apps get the runtime from the `@use-stellar/vue/nuxt` module instead of calling this.

## Differences from React

React wraps the tree in a `StellarProvider` component. Vue installs the plugin on the app, so there is nothing to wrap.

## Related hooks

- [`createStellarTestHarness`](./create-stellar-test-harness.md) - provides a runtime to composables in tests.
- [`useBalance`](./use-balance.md) - a composable that reads through this runtime.
