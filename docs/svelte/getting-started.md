# Svelte

`@use-stellar/svelte` gives Svelte 5 apps the same network, cache, wallet and transaction layer as the React hooks and Vue composables, through runes. It is built from `packages/svelte` and is not on npm yet. Examples use testnet only.

## Set up the context

Call `setStellarContext` once, in the root layout. In SvelteKit that is `src/routes/+layout.svelte`. Never create the runtime at module scope: on the server, module state is shared by every request.

```svelte
<script lang="ts">
  import { setStellarContext } from "@use-stellar/svelte"

  let { children } = $props()

  setStellarContext({ network: "testnet", autoConnect: true })
</script>

{@render children()}
```

Any component below it calls `getStellarRuntime()`, or one of the `use*` APIs, during initialisation. Without a context above it, `getStellarRuntime()` throws an error that says where to add one.

## Wallet

```svelte
<script lang="ts">
  import { useWallet } from "@use-stellar/svelte"

  const wallet = useWallet()
</script>

{#if wallet.connected}
  <p>{wallet.walletName}: {wallet.address}</p>
  <button onclick={wallet.disconnect}>Disconnect</button>
{:else}
  <button disabled={wallet.connecting} onclick={() => wallet.connect("freighter")}>Connect</button>
  {#if wallet.error?.code === "WALLET_REQUEST_REJECTED"}<p>Request rejected in the wallet.</p>{/if}
{/if}
```

With `autoConnect`, a reload reconnects silently when the wallet allows it. A wallet that would show a prompt is remembered but left disconnected until the user clicks Connect.

## Payments and trustlines

`useSendPayment`, `useAddTrustline` and `usePathPayment` share one shape: the submit function, plus `loading`, `error`, `result` and `reset()`.

```svelte
<script lang="ts">
  import { useSendPayment } from "@use-stellar/svelte"

  const payment = useSendPayment()
</script>

<button disabled={payment.loading} onclick={() => payment.send({ to: "G…", amount: "1", asset: "XLM" })}>
  Send 1 XLM
</button>
{#if payment.result?.status === "pending"}<p>Submitted; waiting for {payment.result.hash}</p>{/if}
```

## Soroban

```svelte
<script lang="ts">
  import { useContractEvents, useSorobanContract } from "@use-stellar/svelte"

  let { contractId } = $props()
  const name = useSorobanContract<string>(() => ({ contractId, method: "name" }))
  const events = useContractEvents(() => ({ contractIds: [contractId], interval: 5_000 }))
</script>

<p>{name.loading ? "…" : name.data}</p>
<p>{events.events.length} events since ledger {events.latestLedger}</p>
```

Event polling stops when the component is destroyed.

## Outside components

`createStellarRuntime` builds a runtime without a component, for tests and scripts:

```ts
import { createStellarRuntime } from "@use-stellar/svelte"

const runtime = createStellarRuntime({ network: "testnet", transactionTimeout: 60 })
runtime.network // "testnet"
runtime.wallet.connected // false
```
