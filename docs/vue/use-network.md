# useNetwork

Reads the network the Vue runtime is on, switches a running app to another network, and reports when the connected wallet is on a different network than the app.

## Installation

```bash
npm install @use-stellar/vue @stellar/stellar-sdk vue
```

## Import

```ts
import { useNetwork } from "@use-stellar/vue"
```

## Basic usage

This component shows the active network and warns when the wallet signs for a different one.

```vue
<script setup lang="ts">
import { useNetwork } from "@use-stellar/vue"

const { network, networkConfig, isMismatch } = useNetwork()
</script>

<template>
  <p>Network: {{ network }} ({{ networkConfig.horizonUrl }})</p>
  <p v-if="isMismatch" role="alert">
    Your wallet is on a different network. Switch it to {{ network }} before signing.
  </p>
</template>
```

## Parameters

`useNetwork()` takes no parameters.

`switchNetwork` accepts:

| Parameter | Type                                                                                | Required | Default | Description                                                                       |
| --------- | ----------------------------------------------------------------------------------- | -------- | ------- | --------------------------------------------------------------------------------- |
| `network` | `StellarNetwork` (`"testnet"`, `"futurenet"` or `"mainnet"`)                        | Yes      | -       | The network to move the app to.                                                   |
| `config`  | `Partial<Pick<NetworkConfig, "horizonUrl" \| "sorobanUrl" \| "networkPassphrase">>` | No       | -       | Endpoint overrides for this network. Any field left out keeps the built-in value. |

## Return values

| Property        | Type                                   | Description                                                                                 |
| --------------- | -------------------------------------- | ------------------------------------------------------------------------------------------- |
| `network`       | `ComputedRef<StellarNetwork>`          | The active network.                                                                         |
| `networkConfig` | `ComputedRef<NetworkConfig>`           | The resolved Horizon URL, Soroban URL and passphrase for `network`.                         |
| `isTestnet`     | `ComputedRef<boolean>`                 | `true` on testnet.                                                                          |
| `isMainnet`     | `ComputedRef<boolean>`                 | `true` on mainnet.                                                                          |
| `walletNetwork` | `ComputedRef<WalletNetworkId \| null>` | The network the connected wallet reports, or `null` when no wallet has reported one.        |
| `isMismatch`    | `ComputedRef<boolean>`                 | `true` when a connected wallet's passphrase differs from `networkConfig.networkPassphrase`. |
| `switchNetwork` | `(network, config?) => void`           | Moves the running app to `network`. Throws for an unsupported network and changes nothing.  |

## What a switch does

- **Read composables refetch.** Every query key includes the Horizon URL and network, so `useBalance`, `usePayments` and the rest fetch again from the new endpoints. Data cached for the old network stays under its own key, so switching back is served from cache while fresh.
- **Soroban reads, contract events and payment streams move too.** `useSorobanContract` simulates against the new RPC, `useContractEvents` restarts its poller there, and `useStreamPayments` reconnects to the new Horizon.
- **Write composables sign for the new network.** They read the runtime when called, so a `send()` after the switch uses the new passphrase, even from a composable created before it.
- **The wallet stays connected.** A switch never disconnects it. If the wallet is still on the old network, `isMismatch` becomes `true` and write actions report a network mismatch until the user changes the wallet's network.
- **A pending silent restore is cancelled.** With `autoConnect`, a restore still in progress when the network changes is dropped rather than connecting to the old network.

## Examples

### Example 1 - a network toggle

```vue
<script setup lang="ts">
import { useNetwork } from "@use-stellar/vue"

const { network, switchNetwork } = useNetwork()
</script>

<template>
  <select
    :value="network"
    @change="switchNetwork(($event.target as HTMLSelectElement).value as 'testnet' | 'futurenet')"
  >
    <option value="testnet">Testnet</option>
    <option value="futurenet">Futurenet</option>
  </select>
</template>
```

### Example 2 - switching to a self-hosted Horizon

Overrides apply to that switch only. A later `switchNetwork("testnet")` with no `config` goes back to the built-in endpoints.

```ts
import { useNetwork } from "@use-stellar/vue"

const { switchNetwork } = useNetwork()

switchNetwork("testnet", { horizonUrl: "https://horizon-testnet.example.internal" })
```

### Example 3 - blocking writes on a mismatch

```vue
<script setup lang="ts">
import { useNetwork, useSendPayment } from "@use-stellar/vue"

const { network, isMismatch } = useNetwork()
const { send, loading } = useSendPayment()

function pay() {
  return send({
    to: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    asset: "XLM",
    amount: "1",
  })
}
</script>

<template>
  <p v-if="isMismatch">Switch your wallet to {{ network }} to continue.</p>
  <button type="button" :disabled="isMismatch || loading" @click="pay">Send 1 XLM</button>
</template>
```

## TypeScript

```ts
interface UseNetworkReturn {
  network: ComputedRef<StellarNetwork>
  networkConfig: ComputedRef<NetworkConfig>
  isTestnet: ComputedRef<boolean>
  isMainnet: ComputedRef<boolean>
  walletNetwork: ComputedRef<WalletNetworkId | null>
  isMismatch: ComputedRef<boolean>
  switchNetwork: (
    network: StellarNetwork,
    config?: Partial<Pick<NetworkConfig, "horizonUrl" | "sorobanUrl" | "networkPassphrase">>
  ) => void
}
```

The runtime from `useStellarRuntime()` exposes the same `switchNetwork`, and its `network` and `networkConfig` properties are reactive.

## Common errors

| Error                                    | Cause                                                 | Fix                                                 |
| ---------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- |
| `unsupported network "custom"`           | `switchNetwork` was given a network the plugin lacks. | Use `"testnet"`, `"futurenet"` or `"mainnet"`.      |
| `isMismatch` stays `true` after a switch | The wallet is still on the previous network.          | Ask the user to change the network in their wallet. |
| `WRONG_NETWORK` from a write composable  | A transaction was sent while the networks disagreed.  | Check `isMismatch` before calling `send()`.         |

## Differences from React

React's `useNetwork` returns plain values and has no `switchNetwork`: a React app switches by changing the `network` prop on `StellarProvider`. Vue returns computed refs, so read them with `.value` in scripts; templates unwrap them automatically. Vue also returns `walletNetwork` and `isMismatch` here, which React exposes from `useWallet` as `walletNetwork` and `isNetworkMismatch`.

## Related hooks

- [React `useNetwork`](../hooks/use-network.md) - the equivalent React API.
- [`createStellarPlugin`](./create-stellar-plugin.md) - sets the network the app starts on.
- [`useBalance`](./use-balance.md) - an example of a read composable that refetches after a switch.
