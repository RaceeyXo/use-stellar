# useOrderbook

Fetches the order book for a pair of assets on the Stellar decentralized exchange, and can keep it up to date.

An order book lists every open offer for a pair. Bids are offers to buy the first asset. Asks are offers to sell it. The gap between the best bid and the best ask is the spread. To list one account's offers instead, use [`useOffers`](./use-offers.md).

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useOrderbook } from "use-stellar"
```

## Basic usage

This component shows the best testnet XLM/USDC prices.

```tsx
import { useOrderbook } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function XlmUsdcMarket() {
  const { bids, asks, loading, error } = useOrderbook({ selling: "XLM", buying: USDC })

  if (loading && bids.length === 0 && asks.length === 0) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <div>
      <p>Best bid: {bids[0]?.price ?? "none"} USDC per XLM</p>
      <p>Best ask: {asks[0]?.price ?? "none"} USDC per XLM</p>
    </div>
  )
}
```

## Parameters

| Parameter  | Type      | Required | Default | Description                                                                                                   |
| ---------- | --------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `selling`  | `Asset`   | Yes      | —       | The base asset: the one being priced. `"XLM"` or `{ code, issuer }`.                                          |
| `buying`   | `Asset`   | Yes      | —       | The counter asset: the one prices are measured in. `"XLM"` or `{ code, issuer }`.                             |
| `limit`    | `number`  | No       | `20`    | The most bids, and the most asks, to return.                                                                  |
| `watch`    | `boolean` | No       | `false` | When `true`, refetches the book every `interval` milliseconds. See [Polling with watch](#polling-with-watch). |
| `interval` | `number`  | No       | `5000`  | Milliseconds between polls when `watch` is `true`.                                                            |
| `enabled`  | `boolean` | No       | `true`  | When `false`, the hook makes no request and does not poll.                                                    |

## Return values

| Property      | Type                   | Description                                                                                  |
| ------------- | ---------------------- | -------------------------------------------------------------------------------------------- |
| `bids`        | `OrderbookEntry[]`     | Offers to buy `selling`, highest price first. Empty until the book loads.                    |
| `asks`        | `OrderbookEntry[]`     | Offers to sell `selling`, lowest price first. Empty until the book loads.                    |
| `spread`      | `string \| null`       | Best ask minus best bid, in `buying`. `null` when either side is empty.                      |
| `midPrice`    | `string \| null`       | The average of the best bid and the best ask, in `buying`. `null` when either side is empty. |
| `loading`     | `boolean`              | `true` while a request is in flight, including each poll.                                    |
| `error`       | `StellarError \| null` | The error from the last request, otherwise `null`.                                           |
| `lastUpdated` | `Date \| null`         | When the book was last fetched. `null` before the first fetch.                               |
| `refetch`     | `() => Promise<void>`  | Fetches the book again now.                                                                  |

Each `OrderbookEntry` has these fields:

| Field    | Type                       | Description                                                                            |
| -------- | -------------------------- | -------------------------------------------------------------------------------------- |
| `price`  | `string`                   | Units of `buying` for one unit of `selling`, as a decimal. Display only.               |
| `priceR` | `{ n: number; d: number }` | The same price as an exact fraction, `n / d`. Use this for arithmetic.                 |
| `amount` | `string`                   | How much is on offer at this price. See [Which asset is which](#which-asset-is-which). |

## Which asset is which

`selling` is the base asset. `buying` is the counter asset. Every price in the book, on both sides, is the number of `buying` units for one `selling` unit.

With `selling: "XLM"` and `buying` USDC, a price of `"0.25"` means 0.25 USDC for 1 XLM.

- An **ask** is an offer to sell XLM for USDC. Its `amount` is in XLM, the base asset.
- A **bid** is an offer to buy XLM with USDC. Horizon reports its `amount` in USDC, the counter asset, because that is what the bidder is giving away.

Swap `selling` and `buying` to see the same market from the other side. The prices become `1 / price`, and bids and asks trade places.

`spread` and `midPrice` are measured in `buying` too. They are computed from `priceR` with whole-number arithmetic, so they never pick up floating-point rounding errors.

## Polling with watch

With `watch: true` the hook refetches the book every `interval` milliseconds. It also:

- **Pauses while the app is hidden.** No request is made from a background tab, or a backgrounded React Native app. When the app comes back, it refreshes the book once, then polling resumes.
- **Respects rate limits.** After a 429, no poll runs until Horizon's `Retry-After` window has passed.
- **Never overlaps requests.** No new request starts while one, or its retry back-off, is still in flight.
- **Guards the interval.** `0`, a negative number, `NaN` or `Infinity` falls back to `5000` instead of flooding Horizon.
- **Cleans up.** The timer is cleared on unmount, and when `watch` or `enabled` turns off.

The book stays on screen during each poll. `loading` turns `true` while the poll runs, so check `bids.length` or `lastUpdated` before showing a loading state.

The poller is exported from `use-stellar/core` as `startFocusAwarePoller`, if you need the same behaviour for your own requests.

## Examples

### Example 1 — a live book with spread and mid price

Poll every 10 seconds and show both sides of the book.

```tsx
import { useOrderbook } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function LiveBook() {
  const { bids, asks, spread, midPrice, lastUpdated, error } = useOrderbook({
    selling: "XLM",
    buying: USDC,
    limit: 10,
    watch: true,
    interval: 10_000,
  })

  if (error) return <p>Error: {error.message}</p>
  if (!lastUpdated) return <p>Loading market...</p>

  return (
    <div>
      <p>Spread: {spread === null ? "no market" : `${spread} USDC`}</p>
      <p>Mid price: {midPrice === null ? "no market" : `${midPrice} USDC`}</p>
      <p>Updated at {lastUpdated.toLocaleTimeString()}</p>
      <h3>Asks</h3>
      {asks.map(ask => (
        <div key={`ask-${ask.priceR.n}-${ask.priceR.d}`}>
          {ask.amount} XLM at {ask.price} USDC
        </div>
      ))}
      <h3>Bids</h3>
      {bids.map(bid => (
        <div key={`bid-${bid.priceR.n}-${bid.priceR.d}`}>
          {bid.amount} USDC at {bid.price} USDC per XLM
        </div>
      ))}
    </div>
  )
}
```

### Example 2 — a book the user chooses

Keep the hook idle with `enabled` until the user has picked an asset.

```tsx
import { useState } from "react"
import { useOrderbook } from "use-stellar"

const TESTNET_ASSETS = {
  USDC: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" },
}

function PickAMarket() {
  const [code, setCode] = useState<"USDC" | null>(null)
  const { asks, loading } = useOrderbook({
    selling: "XLM",
    buying: code ? TESTNET_ASSETS[code] : "XLM",
    enabled: code !== null,
  })

  return (
    <div>
      <button onClick={() => setCode("USDC")}>Show XLM/USDC</button>
      {loading && <p>Loading...</p>}
      {code && <p>{asks.length} asks on the book</p>}
    </div>
  )
}
```

### Example 3 — exact arithmetic with priceR

Work out what the best ask costs in total without float rounding, using `BigInt`.

```tsx
import { useOrderbook } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function toStroops(amount: string): bigint {
  const [whole, fraction = ""] = amount.split(".")
  return BigInt(whole + fraction.padEnd(7, "0"))
}

function BestAskCost() {
  const { asks } = useOrderbook({ selling: "XLM", buying: USDC, limit: 1 })
  const best = asks[0]
  if (!best) return <p>No asks.</p>

  const costInStroops = (toStroops(best.amount) * BigInt(best.priceR.n)) / BigInt(best.priceR.d)

  return (
    <p>
      Buying all {best.amount} XLM at the best ask costs {costInStroops.toString()} stroops of USDC.
    </p>
  )
}
```

### Example 4 — handling errors and retrying

```tsx
import { useOrderbook } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function BookWithRetry() {
  const { bids, asks, error, refetch } = useOrderbook({ selling: "XLM", buying: USDC })

  if (error) {
    return (
      <div>
        <p>Could not load the order book: {error.message}</p>
        <button onClick={() => refetch()}>Try again</button>
      </div>
    )
  }

  return (
    <p>
      {bids.length} bids and {asks.length} asks
    </p>
  )
}
```

## TypeScript

```ts
import type { Asset, StellarError } from "use-stellar"

interface UseOrderbookOptions {
  selling: Asset
  buying: Asset
  limit?: number
  watch?: boolean
  interval?: number
  enabled?: boolean
}

interface OrderbookEntry {
  priceR: { n: number; d: number }
  price: string
  amount: string
}

interface UseOrderbookReturn {
  bids: OrderbookEntry[]
  asks: OrderbookEntry[]
  spread: string | null
  midPrice: string | null
  loading: boolean
  error: StellarError | null
  lastUpdated: Date | null
  refetch: () => Promise<void>
}
```

## Common errors

| Error code         | Cause                                                                    | Fix                                                                         |
| ------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `VALIDATION_ERROR` | `"Order books require XLM or an issued asset"`. You passed pool shares.  | Pass `"XLM"` or `{ code, issuer }` for both `selling` and `buying`.         |
| `RATE_LIMITED`     | Horizon answered with a 429. Polling waits for the `Retry-After` window. | Raise `interval`, or mount fewer order books at once.                       |
| `NETWORK_ERROR`    | You are offline, or Horizon could not be reached.                        | Check the connection, then call `refetch()`.                                |
| Empty book         | Nobody has an open offer for this pair on this network.                  | Check the issuer. Testnet markets are thin, so place an offer to test with. |

## Notes

- Order books for the same pair, network and `limit` share one cached request across components.
- A successful `useManageOffer` call, or a path payment, marks every cached order book on the network stale. See [Caching](../guides/caching.md#cache-invalidation).
- Testnet is reset from time to time, and its markets are thin. An empty book or a wide spread is normal there.
- Every example on this page uses testnet.

## Related hooks

- [`useManageOffer`](./use-manage-offers.md) — place an offer at a price you read from the book.
- [`useOffers`](./use-offers.md) — the offers of one account.
- [`useTrades`](./use-trades.md) — trades that already filled for this pair.
- [`usePathPayment`](./use-path-payment.md) — swap through the book in one payment.
