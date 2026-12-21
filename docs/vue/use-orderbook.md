# useOrderBook

Read and optionally poll the order book for a Stellar asset pair.

```ts
const book = useOrderBook({ selling: "XLM", buying: usdc, watch: true })
```

The composable shares its query key and error mapping with the React hook and remains idle during SSR.

With `watch`, polling pauses while the app is hidden and refreshes once on focus, skips polls during a `Retry-After` window or while a request is in flight, and falls back to a 5 second interval for an `interval` that is not a positive number. See the [React `useOrderbook`](../hooks/use-orderbook.md#polling-with-watch) page.

