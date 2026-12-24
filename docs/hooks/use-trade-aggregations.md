# useTradeAggregations

Loads OHLCV buckets (open, high, low, close and volume) for a market from Horizon's `/trade_aggregations`, for price charts.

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

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }

function LastDay() {
  const { data, loading, error } = useTradeAggregations({
    baseAsset: "XLM",
    counterAsset: USDC,
    resolution: 3600,
    start: Date.now() - 24 * 60 * 60 * 1000,
    end: Date.now(),
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>{error.message}</p>
  if (!data?.length) return <p>No trades in the last day.</p>

  const last = data[data.length - 1]
  return <p>Last hour closed at {last.close} USDC per XLM</p>
}
```

## Parameters

| Parameter      | Type                                          | Required | Default | Description                                                                       |
| :------------- | :-------------------------------------------- | :------- | :------ | :-------------------------------------------------------------------------------- |
| `baseAsset`    | `Asset`                                       | Yes      | —       | `"XLM"` or `{ code, issuer }`. Prices are in counter asset per base asset.        |
| `counterAsset` | `Asset`                                       | Yes      | —       | The asset prices are quoted in.                                                   |
| `resolution`   | `60 \| 300 \| 900 \| 3600 \| 86400 \| 604800` | Yes      | —       | Bucket size in seconds: 1 minute, 5 minutes, 15 minutes, 1 hour, 1 day or 1 week. |
| `start`        | `Date \| string \| number`                    | Yes      | —       | Rounded down to the start of its bucket.                                          |
| `end`          | `Date \| string \| number`                    | Yes      | —       | Rounded up to the end of its bucket, so the bucket in progress is included.       |
| `enabled`      | `boolean`                                     | No       | `true`  | Set to `false` to skip loading.                                                   |

Any other `resolution` is a type error, and a `VALIDATION_ERROR` at runtime.

## Return values

| Property  | Type                         | Description            |
| :-------- | :--------------------------- | :--------------------- |
| `data`    | `TradeAggregation[] \| null` | Buckets, oldest first. |
| `loading` | `boolean`                    | `true` while loading.  |
| `error`   | `StellarError \| null`       | See [Errors](#errors). |
| `refetch` | `() => void`                 | Reloads the range.     |

Each `TradeAggregation` is:

| Field                          | Type     | Description                             |
| :----------------------------- | :------- | :-------------------------------------- |
| `timestamp`                    | `string` | Start of the bucket, ISO 8601.          |
| `open`, `high`, `low`, `close` | `string` | Prices in counter asset per base asset. |
| `average`                      | `string` | Volume-weighted average price.          |
| `baseVolume`                   | `string` | Base asset traded.                      |
| `counterVolume`                | `string` | Counter asset traded.                   |
| `tradeCount`                   | `number` | Trades in the bucket.                   |

Prices and volumes are strings, as Horizon sends them, so no precision is lost. Convert them with `Number()` only where you draw.

## Stable requests

The range is rounded out to whole buckets before it becomes the cache key. Passing `new Date()` or `Date.now()` on every render gives the same key until a new bucket starts, so it does not start a new request each render. Components showing the same market, resolution and range share one request.

## Empty periods

Horizon returns no bucket for a period with no trades. A day with trades only between 09:00 and 11:00, at a 1-hour resolution, gives two buckets, not twenty-four. A market with no trades in the range gives an empty array.

For a chart with evenly spaced bars, fill the gaps yourself. A common choice is a flat bar at the previous close with zero volume:

```ts
import type { TradeAggregation } from "use-stellar"

function fillGaps(buckets: TradeAggregation[], resolutionSeconds: number): TradeAggregation[] {
  const step = resolutionSeconds * 1000
  const filled: TradeAggregation[] = []
  for (const bucket of buckets) {
    const previous = filled[filled.length - 1]
    if (previous) {
      for (
        let t = Date.parse(previous.timestamp) + step;
        t < Date.parse(bucket.timestamp);
        t += step
      ) {
        const close = previous.close
        filled.push({
          timestamp: new Date(t).toISOString(),
          open: close,
          high: close,
          low: close,
          close,
          average: close,
          baseVolume: "0",
          counterVolume: "0",
          tradeCount: 0,
        })
      }
    }
    filled.push(bucket)
  }
  return filled
}
```

## Passing the data to a chart library

use-stellar does not depend on a chart library. Map the buckets to the shape yours expects. Most candlestick charts take a time and four numbers:

```tsx
import { useTradeAggregations } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }

interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
}

function useCandles(): Candle[] {
  const { data } = useTradeAggregations({
    baseAsset: "XLM",
    counterAsset: USDC,
    resolution: 900,
    start: Date.now() - 6 * 60 * 60 * 1000,
    end: Date.now(),
  })
  return (data ?? []).map(bucket => ({
    // Seconds since the epoch, the time format many chart libraries use.
    time: Date.parse(bucket.timestamp) / 1000,
    open: Number(bucket.open),
    high: Number(bucket.high),
    low: Number(bucket.low),
    close: Number(bucket.close),
  }))
}
```

Pass the result to your chart's candlestick series. For a volume histogram, map `baseVolume` the same way.

## Without React

```ts
import { fetchTradeAggregations } from "use-stellar/core"

const buckets = await fetchTradeAggregations(
  {
    network: "testnet",
    networkPassphrase: "Test SDF Network ; September 2015",
    horizonUrl: "https://horizon-testnet.stellar.org",
  },
  {
    baseAsset: "XLM",
    counterAsset: {
      code: "USDC",
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    },
    resolution: 86400,
    start: "2026-01-01T00:00:00Z",
    end: "2026-02-01T00:00:00Z",
  }
)
```

`fetchTradeAggregations` follows every Horizon page.

## Errors

| Code               | When                                                                                                                                                                          |
| :----------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR` | An unsupported resolution, an invalid date, an `end` before `start`, or a range of more than 10,000 buckets (use a shorter range or a larger resolution). No request is made. |
| `NETWORK_ERROR`    | Horizon could not be reached.                                                                                                                                                 |
| `RATE_LIMITED`     | Horizon is limiting requests. The query retries after the delay Horizon gives.                                                                                                |

## Related hooks

- [`useTrades`](./use-trades.md): individual fills.
- [`useOrderbook`](./use-orderbook.md): open offers.
