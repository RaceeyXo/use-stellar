# useStreamPayments

Streams an account's payments from Horizon as they happen, and keeps the newest ones in a bounded buffer.

## Overview

`useStreamPayments` opens a Horizon server-sent events stream for one account. Each new payment, incoming or outgoing, is added to the front of `payments`. The buffer keeps the newest `bufferSize` payments and drops older ones.

The stream is not cached or shared: each call opens its own connection. For paginated history, use [`usePayments`](./use-payments.md).

When the connection drops, the composable reports `NETWORK_ERROR` and reconnects on its own with exponential back-off. It resumes from the last payment it saw, so no payment is skipped or repeated.

When `address` is omitted, the connected wallet address is used, and the stream follows the wallet when the user switches accounts.

## Basic Usage

```ts
import { useStreamPayments } from "@use-stellar/vue"

const { payments, connected, error } = useStreamPayments({
  address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
})

// payments.value[0] is the newest payment
```

## Options

| Option       | Type                                            | Reactive | Default                  | Description                                                                                    |
| ------------ | ----------------------------------------------- | -------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| `address`    | `MaybeRefOrGetter<string \| null \| undefined>` | Yes      | Connected wallet address | The account to stream. `null` or an empty string opens no stream.                              |
| `cursor`     | `MaybeRefOrGetter<string \| undefined>`         | Yes      | `"now"`                  | Where to start. `"now"` streams only new payments; a paging token replays everything after it. |
| `bufferSize` | `MaybeRefOrGetter<number \| undefined>`         | Yes      | `50`                     | How many payments to keep.                                                                     |
| `enabled`    | `MaybeRefOrGetter<boolean \| undefined>`        | Yes      | `true`                   | Set `false` to close the stream.                                                               |

Every option accepts a plain value, a `ref`, or a getter. Changing any of them closes the current stream and opens a new one with an empty buffer. Switching networks with the runtime does the same, so the stream always reads the current network's Horizon.

## Return Value

`payments`, `connected`, `error` and `cursor` are read-only `ComputedRef`s.

| Property    | Type                                | Description                                                                                |
| ----------- | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `payments`  | `ComputedRef<NormalizedPayment[]>`  | The buffered payments, newest first.                                                       |
| `connected` | `ComputedRef<boolean>`              | `true` while the stream is open.                                                           |
| `error`     | `ComputedRef<StellarError \| null>` | The last connection error, cleared by the next payment.                                    |
| `cursor`    | `ComputedRef<string \| null>`       | The paging token of the last payment received. Save it to resume later.                    |
| `reconnect` | `() => void`                        | Closes the stream and opens it again at once, from the last cursor, skipping the back-off. |
| `clear`     | `() => void`                        | Empties `payments`. The stream stays open.                                                 |

```ts
interface NormalizedPayment {
  id: string
  txHash: string
  type: string
  from: string
  to: string
  amount: string
  asset: Asset
  direction: "incoming" | "outgoing"
  createdAt: string
}
```

## Example: Live Payment Feed

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useStreamPayments } from "@use-stellar/vue"

const address = ref("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5")
const paused = ref(false)

const { payments, connected, error, reconnect, clear } = useStreamPayments({
  address,
  bufferSize: 20,
  enabled: () => !paused.value,
})
</script>

<template>
  <div>
    <p>{{ connected ? "Live" : "Disconnected" }}</p>
    <p v-if="error">
      {{ error.message }}
      <button @click="reconnect">Reconnect now</button>
    </p>

    <label><input v-model="paused" type="checkbox" /> Pause</label>
    <button @click="clear">Clear</button>

    <ul>
      <li v-for="payment in payments" :key="payment.id">
        {{ payment.direction === "incoming" ? "Received" : "Sent" }}
        {{ payment.amount }}
        {{ typeof payment.asset === "string" ? payment.asset : payment.asset.code }}
      </li>
    </ul>
  </div>
</template>
```

## Error Handling

The stream has one error code:

| Code            | Cause                                                                                |
| --------------- | ------------------------------------------------------------------------------------ |
| `NETWORK_ERROR` | The connection to Horizon dropped or could not open. The composable is reconnecting. |

You do not need to retry. The composable reconnects with back-off, and the next payment clears `error`. Call `reconnect()` to skip the wait, for example from a "Reconnect now" button.

```ts
import { watch } from "vue"
import { useStreamPayments } from "@use-stellar/vue"

const { error } = useStreamPayments()

watch(error, value => {
  if (value?.code === "NETWORK_ERROR") console.warn("Payment stream reconnecting...")
})
```

## Server Rendering and Unmounting

- **Server rendering:** no connection is opened. The server renders `payments: []` and `connected: false`. The stream opens after the component mounts in the browser.
- **Unmounting:** when the component or effect scope is disposed, the stream is closed and any pending reconnect is cancelled. No connection outlives the component.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useStreamPayments } from "@use-stellar/vue"

const harness = createStellarTestHarness({ network: "testnet" })

const result = harness.run(() =>
  useStreamPayments({ address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" })
)

// Mock the Horizon stream, then assert on result.payments.value.

harness.dispose() // Closes the stream.
```

The harness runs outside a component, so the stream opens as soon as `run()` is called.
