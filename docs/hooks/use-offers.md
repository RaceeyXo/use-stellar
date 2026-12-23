# useOffers

Fetches the open offers an account has on the Stellar decentralized exchange, one page at a time.

An offer is a standing order to trade one asset for another at a fixed price. It stays on the exchange until it is filled or cancelled. To place, change or cancel an offer, use [`useManageOffer`](./use-manage-offers.md). To read the whole market for a pair instead of one account, use [`useOrderbook`](./use-orderbook.md).

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useOffers } from "use-stellar"
```

## Basic usage

This component lists the open offers of the connected wallet.

```tsx
import { useOffers } from "use-stellar"

function MyOffers() {
  const { offers, loading, error } = useOffers()

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>
  if (offers.length === 0) return <p>You have no open offers.</p>

  return (
    <ul>
      {offers.map(offer => (
        <li key={offer.id}>
          Offer {offer.id}: {offer.amount} for sale at {offer.price}
        </li>
      ))}
    </ul>
  )
}
```

## Parameters

`useOffers` takes one optional object.

| Parameter | Type              | Required | Default                  | Description                                                                                             |
| --------- | ----------------- | -------- | ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `address` | `string \| null`  | No       | Connected wallet address | The account whose offers to read. When neither this nor a connected wallet is set, the hook stays idle. |
| `limit`   | `number`          | No       | `10`                     | How many offers to show on each page.                                                                   |
| `order`   | `"asc" \| "desc"` | No       | `"desc"`                 | `"desc"` lists the newest offers first. `"asc"` lists the oldest first.                                 |
| `cursor`  | `string`          | No       | none                     | Start after this paging token instead of at the first page.                                             |

## Return values

| Property    | Type                   | Description                                                                          |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------ |
| `offers`    | `NormalizedOffer[]`    | The offers on the current page. An empty array while idle or loading the first page. |
| `loading`   | `boolean`              | `true` while the first page or a page step is loading.                               |
| `error`     | `StellarError \| null` | The error from the last fetch or page step, otherwise `null`.                        |
| `refetch`   | `() => void`           | Reloads the first page.                                                              |
| `fetchNext` | `() => Promise<void>`  | Loads the next page. Does nothing before the first page has loaded.                  |
| `fetchPrev` | `() => Promise<void>`  | Loads the previous page. Offers keep the same `order` as the rest of the list.       |
| `hasNext`   | `boolean`              | `true` when there is a next page.                                                    |
| `hasPrev`   | `boolean`              | `true` when there is a previous page.                                                |

Each `NormalizedOffer` has these fields:

| Field     | Type                       | Description                                                                          |
| --------- | -------------------------- | ------------------------------------------------------------------------------------ |
| `id`      | `string`                   | The offer ID. Pass it to `updateOffer` or `cancelOffer` from `useManageOffer`.       |
| `seller`  | `string`                   | The account that owns the offer.                                                     |
| `selling` | `Asset`                    | The asset the account is giving away.                                                |
| `buying`  | `Asset`                    | The asset the account wants in return.                                               |
| `amount`  | `string`                   | How much of `selling` is still for sale.                                             |
| `price`   | `string`                   | How many units of `buying` the account asks for one unit of `selling`. Display only. |
| `priceR`  | `{ n: number; d: number }` | The same price as an exact fraction, `n / d`. Use this for arithmetic.               |

## How to read an offer

The ledger stores every offer as a sell offer. That holds even when you placed it with `side: "buy"`. So `amount` is always measured in `selling`, and `price` is always measured in `buying` per one unit of `selling`.

For example, an offer with `selling: "XLM"`, `buying` USDC, `amount: "100"` and `price: "0.25"` means: "I sell up to 100 XLM, and I want 0.25 USDC for each one." If the whole offer fills, you receive 100 × 0.25 = 25 USDC.

`amount` goes down as the offer is partly filled. When the offer is completely filled, it disappears from the list.

## Paging

Horizon returns offers in pages. The hook loads the first page for you. After that, you move through the list with `fetchNext` and `fetchPrev`.

- `hasNext` and `hasPrev` tell you whether there is anywhere to go. Use them to disable your buttons.
- While a page step is loading, `loading` is `true` and `offers` still holds the current page.
- If a page step fails, `offers` is cleared and `error` is set. Call `refetch()` to go back to the first page.
- Pass `cursor` to start somewhere other than the first page. A cursor is the paging token of the offer to start after.

To know whether another page exists, the hook asks Horizon for one record more than `limit`. That extra record is never shown, and it is never skipped either: it is the first offer of the next page.

## Examples

### Example 1 — offers of a specific testnet account

Pass `address` to read any account, connected or not.

```tsx
import { useOffers } from "use-stellar"

const TESTNET_ACCOUNT = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

function AccountOffers() {
  const { offers, loading, error } = useOffers({ address: TESTNET_ACCOUNT })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <ul>
      {offers.map(offer => (
        <li key={offer.id}>
          {offer.amount} at {offer.price} (exact: {offer.priceR.n}/{offer.priceR.d})
        </li>
      ))}
    </ul>
  )
}
```

### Example 2 — paging through offers

Show five offers at a time, oldest first, with previous and next buttons.

```tsx
import { useOffers } from "use-stellar"

function PagedOffers() {
  const { offers, loading, error, hasNext, hasPrev, fetchNext, fetchPrev } = useOffers({
    limit: 5,
    order: "asc",
  })

  if (error) return <p>Error: {error.message}</p>

  return (
    <div>
      <ul>
        {offers.map(offer => (
          <li key={offer.id}>
            Offer {offer.id}: {offer.amount} at {offer.price}
          </li>
        ))}
      </ul>
      <button onClick={fetchPrev} disabled={!hasPrev || loading}>
        Previous
      </button>
      <button onClick={fetchNext} disabled={!hasNext || loading}>
        Next
      </button>
    </div>
  )
}
```

### Example 3 — naming the assets

`selling` and `buying` are either `"XLM"` or an issued asset with a `code` and an `issuer`.

```tsx
import { useOffers } from "use-stellar"
import type { Asset } from "use-stellar"

function assetLabel(asset: Asset): string {
  if (asset === "XLM") return "XLM"
  if (asset === "liquidity_pool_shares") return "pool shares"
  return asset.code
}

function OfferTable() {
  const { offers } = useOffers()

  return (
    <table>
      <tbody>
        {offers.map(offer => (
          <tr key={offer.id}>
            <td>
              Sell {offer.amount} {assetLabel(offer.selling)}
            </td>
            <td>
              for {offer.price} {assetLabel(offer.buying)} each
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
```

### Example 4 — handling errors and retrying

```tsx
import { useOffers } from "use-stellar"

function OffersWithRetry() {
  const { offers, error, refetch } = useOffers()

  if (error) {
    return (
      <div>
        <p>Could not load your offers: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return <p>You have {offers.length} open offers on this page.</p>
}
```

## TypeScript

```ts
import type { Asset, StellarError } from "use-stellar"

interface UseOffersOptions {
  address?: string | null
  limit?: number
  order?: "asc" | "desc"
  cursor?: string
}

interface NormalizedOffer {
  id: string
  seller: string
  selling: Asset
  buying: Asset
  amount: string
  priceR: { n: number; d: number }
  price: string
}

interface UseOffersReturn {
  offers: NormalizedOffer[]
  loading: boolean
  error: StellarError | null
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}
```

## Common errors

| Error code      | Cause                                                       | Fix                                                                                |
| --------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `RATE_LIMITED`  | Horizon received too many requests and answered with a 429. | Wait, then call `refetch()`. Avoid mounting many lists for the same account.       |
| `NETWORK_ERROR` | You are offline, or Horizon could not be reached.           | Check the connection, then call `refetch()`.                                       |
| No offers shown | Neither `address` nor a connected wallet is set.            | Connect a wallet with `useWallet`, or pass `address`. The hook is idle until then. |

## Notes

- The first page is cached and shared with every other `useOffers` call for the same account, network, `limit`, `order` and `cursor`. Pages you reach with `fetchNext` or `fetchPrev` are not cached.
- After a successful `useManageOffer` call, the account's offers are marked stale. A mounted `useOffers` then reloads its first page.
- Changing `address`, `limit`, `order` or `cursor` loads a new first page.
- Every example on this page uses testnet.

## Related hooks

- [`useManageOffer`](./use-manage-offers.md) — place, change and cancel the offers this hook lists.
- [`useOrderbook`](./use-orderbook.md) — every offer for a pair, not just one account's.
- [`useTrades`](./use-trades.md) — the trades that filled offers.
- [`useOffers` for Vue](../vue/use-offers.md) — the same options as refs or getters.
