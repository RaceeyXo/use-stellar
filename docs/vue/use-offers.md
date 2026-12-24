# useOffers

Lists an account's open offers on the Stellar DEX, one page at a time, through the shared query cache.

## Overview

An offer is a standing order on Stellar's built-in exchange: "sell this much of asset A for asset B at this price". It stays open until it is filled or cancelled.

`useOffers` reads an account's open offers from Horizon. Results are cached in the shared `QueryStore`, so two components showing the same account's first page make one request. The query key matches the React `useOffers` hook.

When `address` is omitted, the connected wallet address is used, and the list follows the wallet when the user switches accounts.

To create, change or cancel an offer, use [`useManagerOffer`](./use-manage-offers.md).

## Basic Usage

```ts
import { useOffers } from "@use-stellar/vue"

const { offers, loading, error, hasNext, fetchNext } = useOffers({
  address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  limit: 20,
})
```

## Options

| Option    | Type                                             | Reactive | Default                  | Description                                                                     |
| --------- | ------------------------------------------------ | -------- | ------------------------ | ------------------------------------------------------------------------------- |
| `address` | `MaybeRefOrGetter<string \| null \| undefined>`  | Yes      | Connected wallet address | The account whose offers to list. `null` or an empty string disables the query. |
| `limit`   | `MaybeRefOrGetter<number \| undefined>`          | Yes      | `10`                     | Offers per page.                                                                |
| `order`   | `MaybeRefOrGetter<"asc" \| "desc" \| undefined>` | Yes      | `"desc"`                 | `"desc"` lists the newest offers first.                                         |
| `cursor`  | `MaybeRefOrGetter<string \| undefined>`          | Yes      | —                        | Start after this paging token instead of at the first page.                     |

Every option accepts a plain value, a `ref`, or a getter. Changing one loads the first page for the new options.

Passing `address: undefined` is the same as leaving it out: the wallet address is used. Pass `null` to show nothing.

## Return Value

`offers`, `loading`, `error`, `hasNext` and `hasPrev` are read-only `ComputedRef`s.

| Property    | Type                                | Description                                                                                     |
| ----------- | ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `offers`    | `ComputedRef<NormalizedOffer[]>`    | The offers on the current page. Empty while loading the first page, when disabled, or on error. |
| `loading`   | `ComputedRef<boolean>`              | `true` while the first page or a page turn is loading.                                          |
| `error`     | `ComputedRef<StellarError \| null>` | The failure from the last request or page turn, or `null`.                                      |
| `refetch`   | `() => Promise<void>`               | Reloads the first page.                                                                         |
| `fetchNext` | `() => Promise<void>`               | Shows the next page. Does nothing before the first page has loaded.                             |
| `fetchPrev` | `() => Promise<void>`               | Shows the previous page, in the same order as before.                                           |
| `hasNext`   | `ComputedRef<boolean>`              | Whether a next page exists.                                                                     |
| `hasPrev`   | `ComputedRef<boolean>`              | Whether a previous page exists.                                                                 |

```ts
interface NormalizedOffer {
  id: string
  seller: string
  selling: Asset
  buying: Asset
  amount: string
  /** Exact price as a rational. Use this for arithmetic. */
  priceR: { n: number; d: number }
  /** Decimal price, for display. */
  price: string
}
```

Page turns are not cached: `fetchNext` and `fetchPrev` always ask Horizon. A page-turn failure sets `error` and keeps the current page on screen.

## Example: Paginated Offer List

```vue
<script setup lang="ts">
import { useOffers, type Asset } from "@use-stellar/vue"

// Lists the connected wallet's offers.
const { offers, loading, error, hasNext, hasPrev, fetchNext, fetchPrev, refetch } = useOffers({
  limit: 10,
})

function label(asset: Asset): string {
  return typeof asset === "string" ? asset : asset.code
}
</script>

<template>
  <div>
    <p v-if="error">
      {{ error.message }}
      <button @click="refetch">Try again</button>
    </p>
    <p v-else-if="loading && offers.length === 0">Loading offers...</p>
    <p v-else-if="offers.length === 0">No open offers.</p>

    <table v-else>
      <tr v-for="offer in offers" :key="offer.id">
        <td>Sell {{ offer.amount }} {{ label(offer.selling) }}</td>
        <td>for {{ label(offer.buying) }} at {{ offer.price }}</td>
      </tr>
    </table>

    <button :disabled="!hasPrev || loading" @click="fetchPrev">Previous</button>
    <button :disabled="!hasNext || loading" @click="fetchNext">Next</button>
  </div>
</template>
```

## Error Handling

`error` is a `StellarError` with one of these codes:

| Code                | Cause                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| `ACCOUNT_NOT_FOUND` | The account is not funded on this network.                                                              |
| `RATE_LIMITED`      | Horizon rate-limited the request. Retries honour `Retry-After`.                                         |
| `NETWORK_ERROR`     | Horizon could not be reached.                                                                           |
| `UNKNOWN`           | Horizon rejected the request for another reason, such as a malformed address. `error.message` says why. |

```ts
import { useOffers } from "@use-stellar/vue"

const { offers, error } = useOffers({
  address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
})

if (error.value?.code === "ACCOUNT_NOT_FOUND") {
  // Fund the account with useFriendBot first
}
```

## Server Rendering and Unmounting

- **Server rendering:** no request is made. The server renders `offers: []` and `loading: false`, and the first page loads after the component mounts in the browser.
- **Unmounting:** the composable stops listening to the cache when its component or effect scope is disposed. A page turn that finishes after unmount does not update anything that is still shown.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useOffers } from "@use-stellar/vue"

const harness = createStellarTestHarness({
  network: "testnet",
  walletAddress: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
})

// No address: the harness's wallet address is used.
const result = harness.run(() => useOffers({ limit: 5 }))

// Assert on result.offers.value, result.hasNext.value, etc.

harness.dispose()
```

See also [`useOrderBook`](./use-orderbook.md) for every account's offers on one market.
