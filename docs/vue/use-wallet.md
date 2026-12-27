# useWallet

Connects and disconnects a wallet, lists the wallets installed in the browser, and reports the connection to every other composable.

## Installation

```bash
npm install @use-stellar/vue @stellar/stellar-sdk vue
```

Install the SDK of each wallet you offer as well, for example `npm install @stellar/freighter-api`.

## Import

```ts
import { useWallet } from "@use-stellar/vue"
```

## Basic usage

Register the wallets you offer once, at startup. `use-stellar/core` registers no browser wallets itself.

```ts
import { createApp } from "vue"
import { freighterAdapter, registerWalletAdapter } from "use-stellar/core"
import { createStellarPlugin } from "@use-stellar/vue"
import App from "./App.vue"

registerWalletAdapter(freighterAdapter, { override: true })

createApp(App)
  .use(createStellarPlugin({ network: "testnet" }))
  .mount("#app")
```

Then connect from any component:

```vue
<script setup lang="ts">
import { useWallet } from "@use-stellar/vue"

const { address, connected, connecting, error, availableWallets, connect, disconnect } = useWallet()
</script>

<template>
  <button v-if="connected" type="button" @click="disconnect">Disconnect {{ address }}</button>
  <template v-else>
    <button
      v-for="wallet in availableWallets"
      :key="wallet.type"
      type="button"
      :disabled="connecting"
      @click="connect(wallet.type)"
    >
      Connect {{ wallet.name }}
    </button>
  </template>
  <p v-if="error" role="alert">{{ error.message }}</p>
</template>
```

## Parameters

`useWallet()` takes no parameters.

`connect` accepts:

| Parameter | Type         | Required | Default       | Description                                                   |
| --------- | ------------ | -------- | ------------- | ------------------------------------------------------------- |
| `wallet`  | `WalletType` | No       | `"freighter"` | The id of a registered wallet adapter, for example `"rabet"`. |

## Return values

| Property           | Type                                           | Description                                                                                                              |
| ------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `address`          | `ComputedRef<string \| null>`                  | The connected account, or `null`.                                                                                        |
| `connected`        | `ComputedRef<boolean>`                         | `true` once the wallet has connected.                                                                                    |
| `connecting`       | `ComputedRef<boolean>`                         | `true` while a connect, or an `autoConnect` restore, is in progress.                                                     |
| `walletName`       | `ComputedRef<string \| null>`                  | The adapter's display name, for example `"Freighter"`.                                                                   |
| `error`            | `ComputedRef<StellarError \| null>`            | The last connection error. A refused request has the code `WALLET_REQUEST_REJECTED`.                                     |
| `state`            | `ComputedRef<Readonly<WalletState>>`           | The full connection, including `walletNetwork` and `walletNetworkPassphrase`, the network the wallet itself is on.       |
| `availableWallets` | `ShallowRef<readonly WalletAdapterMetadata[]>` | Registered wallets that answer as installed and support this platform. Empty on the server and until the check finishes. |
| `connect`          | `(wallet?: WalletType) => Promise<void>`       | Asks the wallet to connect. It never throws: a failure lands on `error`.                                                 |
| `disconnect`       | `() => void`                                   | Clears the connection and the saved session. The wallet's own `disconnect` is called without waiting for it.             |

## How the connection is shared

- **One connection per app.** Every `useWallet()` call reads and changes the runtime's wallet, so a connect in a header component shows up in every other component.
- **Write composables sign with it.** `useSendPayment`, `useAddTrustline` and the rest use the connected wallet and its network passphrase. When the wallet is on a different network than the app, they fail with `WRONG_NETWORK`; `useNetwork().isMismatch` shows it beforehand.
- **Read composables default to its address.** A composable given no `address` reads the connected account. An address set with `useStellarRuntime().setWalletAddress()` is kept while a connect is in progress and replaced once the wallet connects.
- **Changes inside the wallet are followed.** While connected, switching account or network in the wallet updates `address` and `state.walletNetwork`, for wallets that report changes (Freighter does).
- **The last connect wins.** If `connect()` is called again before the first finishes, the earlier result is dropped and `connecting` ends with the later one.

## Restoring the session

Enable `autoConnect` on the plugin to restore the connection on the next page load:

```ts
createStellarPlugin({ network: "testnet", autoConnect: true })
```

With it, `connect()` saves the session it opens to `localStorage` (or `sessionStorage` with `autoConnect: { enabled: true, storage: "session" }`), and `disconnect()` removes it. Only the wallet identifier is saved, never signing material. Without `autoConnect`, nothing is written. See [`createStellarPlugin`](./create-stellar-plugin.md) for how restoration behaves.

## TypeScript

```ts
interface UseWalletReturn {
  address: ComputedRef<string | null>
  connected: ComputedRef<boolean>
  connecting: ComputedRef<boolean>
  walletName: ComputedRef<string | null>
  error: ComputedRef<StellarError | null>
  state: ComputedRef<Readonly<WalletState>>
  availableWallets: Readonly<ShallowRef<readonly WalletAdapterMetadata[]>>
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
}
```

## Common errors

| Error                     | Cause                                                    | Fix                                                                     |
| ------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| `WALLET_REQUEST_REJECTED` | The user declined the connection in the wallet.          | Let them try again; nothing else needs resetting.                       |
| `WALLET_NOT_INSTALLED`    | The wallet's extension or SDK is missing.                | Offer only `availableWallets`, or link to the wallet's install page.    |
| `VALIDATION_ERROR`        | `connect()` ran on the server.                           | Call it from an event handler or `onMounted`, which run in the browser. |
| `availableWallets` empty  | No adapter is registered, or none answered as installed. | Call `registerWalletAdapter` before installing the plugin.              |

## Differences from React

React's `useWallet` returns plain values spread from the wallet state, plus `refreshWalletNetwork`, `isNetworkMismatch` and `restoredWallet`. Vue returns computed refs, groups the full state under `state`, and adds `availableWallets`. The network mismatch is on [`useNetwork`](./use-network.md) as `isMismatch`. Both run the same core connection logic, so the error codes and the saved session are identical.

## Related hooks

- [React `useWallet`](../hooks/use-wallet.md) - the equivalent React API.
- [`useNetwork`](./use-network.md) - the wallet's network and a mismatch warning.
- [`useSendPayment`](./use-send-payment.md) - signs with the connected wallet.
- [`useSignMessage`](./use-sign-message.md) - signs a message with the connected wallet.
