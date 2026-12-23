# useTradeAggregations

Fetches trade-aggregation (OHLCV) buckets for a Stellar market from Horizon's `/trade_aggregations` endpoint, so you can build price charts without many requests.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useTradeAggregations } from "use-stellar"
```

## Basic usage

```tsx
import { useTradeAggregations } from "use-stellar"

function PriceChart({ baseAsset, counterAsset }: { baseAsset: Asset; counterAsset: Asset }) {
  const { data, loading, error } = useTradeAggregations({
    baseAsset,
    counterAsset,
    resolution: 3600, // 1 hour
    start: new Date("2024-06-01T00:00:00Z"),
    end: new Date("2024-06-02T00:00:00Z"),
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return <p>{data?.length ?? 0} buckets</p>
}
```

## Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `baseAsset` | `Asset` | Yes | — | The base asset of the market (e.g. `"XLM"`). |
| `counterAsset` | `Asset` | Yes | — | The counter asset of the market (e.g. `{ code: "USDC", issuer: "..." }`). |
| `resolution` | `60 \| 300 \| 900 \| 3600 \| 86400 \| 604800` | Yes | — | Bucket resolution in seconds. Any other value is a type error and a `VALIDATION_ERROR`. |
| `start` | `Date \| string` | Yes | — | Start of the time range (inclusive). |
| `end` | `Date \| string` | Yes | — | End of the time range (exclusive). |

## Return values

| Property | Type | Description |
| :--- | :--- | :--- |
| `data` | `TradeAggregation[] \| null` | The buckets, newest-first order is not guaranteed. `null` while loading or after an error. |
| `loading` | `boolean` | `true` while the request is in flight. |
| `error` | `StellarError \| null` | The failure, or `null`. |
| `refetch` | `() => void` | Re-runs the request. |

## Examples

### Example 1 — the common case: hourly buckets for a day

```tsx
import { useTradeAggregations } from "use-stellar"

const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

function HourlyChart() {
  const { data, loading } = useTradeAggregations({
    baseAsset: "XLM",
    counterAsset: USDC,
    resolution: 3600,
    start: new Date("2024-06-01T00:00:00Z"),
    end: new Date("2024-06-02T00:00:00Z"),
  })

  if (loading) return <p>Loading...</p>

  return (
    <ul>
      {data?.map(bucket => (
        <li key={bucket.timestamp}>
          {bucket.timestamp}: {bucket.close}
        </li>
      ))}
    </ul>
  )
}
```

### Example 2 — passing the data to a chart library

The hook returns raw arrays of buckets with prices as strings. No chart library is added as a dependency — map the data into whatever charting library you prefer.

```tsx
import { useTradeAggregations } from "use-stellar"
// import { Line } from "react-chartjs-2"  // your own chart dependency, not provided by use-stellar

const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

function Chart() {
  const { data } = useTradeAggregations({
    baseAsset: "XLM",
    counterAsset: USDC,
    resolution: 3600,
    start: new Date("2024-06-01T00:00:00Z"),
    end: new Date("2024-06-02T00:00:00Z"),
  })

  const labels = data?.map(b => b.timestamp) ?? []
  const closes = data?.map(b => Number(b.close)) ?? []

  return <div>Feed `labels` and `closes` into your chart library.</div>
}
```

### Example 3 — handling errors and retrying

```tsx
import { useTradeAggregations } from "use-stellar"

function WithRetry({ baseAsset, counterAsset }: { baseAsset: Asset; counterAsset: Asset }) {
  const { data, error, refetch } = useTradeAggregations({
    baseAsset,
    counterAsset,
    resolution: 3600,
    start: new Date("2024-06-01T00:00:00Z"),
    end: new Date("2024-06-02T00:00:00Z"),
  })

  if (error) {
    return (
      <div>
        <p>Something went wrong: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return <p>{data?.length ?? 0} buckets</p>
}
```

## TypeScript

```ts
interface TradeAggregation {
  timestamp: string
  open: string
  high: string
  low: string
  close: string
  volume: string
}

interface UseTradeAggregationsReturn {
  data: TradeAggregation[] | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}
```

## Common errors

| Error message | Cause | Fix |
| :--- | :--- | :--- |
| `Unsupported resolution "..."` | The resolution is not one Horizon supports. | Use one of `60`, `300`, `900`, `3600`, `86400` or `604800` seconds. |
| `Invalid contract ID` / network errors | See Horizon error mapping. | Verify the assets and network, and retry. |

## Notes

- The time range is rounded down to the resolution boundary before it enters the cache key. Passing a fresh `Date` on every render does not trigger a new request, because the rounded start and end are identical.
- Empty periods return an empty array (`data` is `[]`, not an error). Horizon has no bucket for a period with no trades.
- Prices and volume are kept as strings — no floating point — so chart values stay exact.
- Every example uses testnet. Never hardcode a mainnet address or asset issuer.

## Related hooks

- [`useTrades`](./use-trades.md) — individual trades, if you need more detail than buckets.
- [`useToken`](./use-token.md) — read and transfer SEP-41 tokens.
