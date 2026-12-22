# useOffers

Fetches an account's open offers on the Stellar DEX (SDEX), one page at a time.

To place, change or cancel an offer, use [`useManageOffer`](./use-manage-offers.md). To read the market rather than one account, use [`useOrderbook`](./use-orderbook.md).

## Import

```ts
import { useOffers } from "use-stellar"
```

## Usage

```tsx
import { useOffers } from "use-stellar"

function MyOffers() {
  const { offers, loading, error, hasNext, hasPrev, fetchNext, fetchPrev } = useOffers({
    // Testnet account. Omit `address` to use the connected wallet.
    address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
    limit: 10,
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <div>
      {offers.map(offer => (
        <div key={offer.id}>
          Selling {offer.amount} at {offer.price}
        </div>
      ))}
      <button onClick={fetchPrev} disabled={!hasPrev}>
        Previous
      </button>
      <button onClick={fetchNext} disabled={!hasNext}>
        Next
      </button>
    </div>
  )
}
```

## Options

| Option    | Type                | Default                  | Description                                          |
| --------- | ------------------- | ------------------------ | ---------------------------------------------------- |
| `address` | `string \| null`    | Connected wallet address | The account whose offers to read. Idle when neither is set. |
| `limit`   | `number`            | `10`                     | Offers per page.                                     |
| `order`   | `"asc" \| "desc"`   | `"desc"`                 | Newest first by default.                             |
| `cursor`  | `string`            | none                     | Start after this paging token instead of at the first page. |

## Return value

| Field       | Type                    | Description                                                                 |
| ----------- | ----------------------- | --------------------------------------------------------------------------- |
| `offers`    | `NormalizedOffer[]`     | The offers on the current page.                                             |
| `loading`   | `boolean`               | True while the first page or a page step is loading.                        |
| `error`     | `StellarError \| null`  | The last fetch or page-step error.                                          |
| `refetch`   | `() => void`            | Reloads the first page.                                                     |
| `fetchNext` | `() => Promise<void>`   | Loads the next page. Does nothing when there is none.                       |
| `fetchPrev` | `() => Promise<void>`   | Loads the previous page, in the same order as the rest.                     |
| `hasNext`   | `boolean`               | Whether a next page exists.                                                 |
| `hasPrev`   | `boolean`               | Whether a previous page exists.                                             |

Each `NormalizedOffer` has `id`, `seller`, `selling` and `buying` assets, `amount` (of the selling asset), `price` as a decimal string, and `priceR` as the exact `{ n, d }` ratio.

## Notes

- The first page is cached and shared with any other `useOffers` call for the same account, network, `limit`, `order` and `cursor`. Page steps are not cached.
- After a successful `useManageOffer` call the account's offers are invalidated, so a mounted `useOffers` reloads its first page.
- Paging asks Horizon for one record more than `limit` to know whether another page exists. The extra record is never shown or skipped.

## Vue

See [`useOffers` for Vue](../vue/use-offers.md). It takes the same options as refs or getters.
