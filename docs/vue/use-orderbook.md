# useOrderBook

Reads the order book for one Stellar asset pair, and can keep it fresh by polling. Results go through the shared query cache.

## Overview

An order book lists every open offer on one market of Stellar's built-in exchange. Bids are offers to buy the `selling` asset with the `buying` asset; asks are offers to sell it.

`useOrderBook` fetches the book from Horizon. It shares its query key and error mapping with the React `useOrderbook` hook, so a Vue and a React reader of the same market share one cache entry.

Vue uses `useOrderBook` with a capital B. The React hook is `useOrderbook`.

## Basic Usage

```ts
import { useOrderBook } from "@use-stellar/vue"

const usdc = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
}

const { bids, asks, data, loading, error } = useOrderBook({ selling: "XLM", buying: usdc })

// data.value?.spread, data.value?.midPrice
```

## Options

| Option     | Type                                     | Reactive | Default | Description                                                                                                         |
| ---------- | ---------------------------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------- |
| `selling`  | `MaybeRefOrGetter<Asset>`                | Yes      | —       | The base asset: `"XLM"` or `{ code, issuer }`.                                                                      |
| `buying`   | `MaybeRefOrGetter<Asset>`                | Yes      | —       | The counter asset: `"XLM"` or `{ code, issuer }`.                                                                   |
| `limit`    | `MaybeRefOrGetter<number \| undefined>`  | Yes      | `20`    | Price levels per side.                                                                                              |
| `watch`    | `MaybeRefOrGetter<boolean \| undefined>` | Yes      | `false` | Re-fetch on an interval.                                                                                            |
| `interval` | `MaybeRefOrGetter<number \| undefined>`  | Yes      | `5000`  | Polling interval in milliseconds when `watch` is on. A value that is not a positive number falls back to 5 seconds. |
| `enabled`  | `MaybeRefOrGetter<boolean \| undefined>` | Yes      | `true`  | Set `false` to skip the request and stop polling.                                                                   |

Every option accepts a plain value, a `ref`, or a getter. Changing `selling`, `buying` or `limit` loads the new book. Changing `watch`, `interval` or `enabled` restarts polling.

### Polling with `watch`

With `watch: true`, the composable polls the book:

- Polling pauses while the page is hidden, and refreshes once when it is visible again.
- No poll runs during a `Retry-After` window after a 429, or while a request (or its retry back-off) is in flight.

See the [React `useOrderbook`](../hooks/use-orderbook.md#polling-with-watch) page for more on polling.

## Return Value

Every return value except `refetch` is a read-only `ComputedRef`.

| Property  | Type                                   | Description                                                       |
| --------- | -------------------------------------- | ----------------------------------------------------------------- |
| `data`    | `ComputedRef<OrderBookResult \| null>` | The whole book. `null` while loading, when disabled, or on error. |
| `bids`    | `ComputedRef<OrderbookEntry[]>`        | Buy offers, best price first. Empty until data arrives.           |
| `asks`    | `ComputedRef<OrderbookEntry[]>`        | Sell offers, best price first. Empty until data arrives.          |
| `loading` | `ComputedRef<boolean>`                 | `true` while the book is loading.                                 |
| `error`   | `ComputedRef<StellarError \| null>`    | The failure, or `null`.                                           |
| `refetch` | `() => Promise<void>`                  | Fetches the book again, ignoring the cache's stale time.          |

```ts
interface OrderBookResult {
  bids: OrderbookEntry[]
  asks: OrderbookEntry[]
  /** Best ask minus best bid, or null when a side is empty. */
  spread: string | null
  /** Halfway between the best bid and the best ask, or null when a side is empty. */
  midPrice: string | null
  lastUpdated: Date
}

interface OrderbookEntry {
  /** Exact price as a rational. Use this for arithmetic. */
  priceR: { n: number; d: number }
  /** Decimal price, for display. */
  price: string
  amount: string
}
```

## Example: Live Order Book

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useOrderBook } from "@use-stellar/vue"

const usdc = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
}

const live = ref(true)
const { bids, asks, data, error } = useOrderBook({
  selling: "XLM",
  buying: usdc,
  limit: 10,
  watch: live,
  interval: 10000,
})
</script>

<template>
  <div>
    <label><input v-model="live" type="checkbox" /> Live updates</label>
    <p v-if="error">{{ error.message }}</p>
    <p v-if="data">Spread: {{ data.spread ?? "none" }}</p>

    <div style="display: flex; gap: 2rem">
      <table>
        <tr>
          <th>Bid</th>
          <th>Amount</th>
        </tr>
        <tr v-for="bid in bids" :key="bid.price">
          <td>{{ bid.price }}</td>
          <td>{{ bid.amount }}</td>
        </tr>
      </table>
      <table>
        <tr>
          <th>Ask</th>
          <th>Amount</th>
        </tr>
        <tr v-for="ask in asks" :key="ask.price">
          <td>{{ ask.price }}</td>
          <td>{{ ask.amount }}</td>
        </tr>
      </table>
    </div>
  </div>
</template>
```

## Error Handling

`error` is a `StellarError` with one of these codes:

| Code               | Cause                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `VALIDATION_ERROR` | An asset is neither `"XLM"` nor `{ code, issuer }`, for example `"liquidity_pool_shares"`. |
| `RATE_LIMITED`     | Horizon rate-limited the request. Polling waits for the `Retry-After` window.              |
| `NETWORK_ERROR`    | Horizon could not be reached.                                                              |
| `UNKNOWN`          | Horizon rejected the request, for example an invalid issuer. `error.message` says why.     |

A market with no offers is not an error: `bids` and `asks` are empty.

```ts
import { useOrderBook } from "@use-stellar/vue"

const { error } = useOrderBook({
  selling: "XLM",
  buying: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
})

if (error.value?.code === "RATE_LIMITED") {
  // Polling resumes on its own after Retry-After
}
```

## Server Rendering and Unmounting

- **Server rendering:** no request is made and no poller starts. The server renders empty `bids` and `asks`. The first request runs after the component mounts in the browser, and polling starts there too.
- **Unmounting:** when the component or effect scope is disposed, polling stops and the composable stops listening to the cache. Other readers of the same market keep their data.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useOrderBook } from "@use-stellar/vue"

const harness = createStellarTestHarness({ network: "testnet" })

const result = harness.run(() =>
  useOrderBook({
    selling: "XLM",
    buying: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
  })
)

// Assert on result.bids.value, result.asks.value, etc.

harness.dispose()
```

See also [`useOffers`](./use-offers.md) for one account's open offers.
