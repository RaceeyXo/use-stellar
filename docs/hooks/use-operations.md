# useOperations

Fetches every operation of a Stellar account, or of one transaction, one page at a time.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useOperations } from "use-stellar"
```

## Basic usage

An operation is one action inside a transaction: a payment, a new trustline, an offer, a settings change or a contract call. `usePayments` shows only payments. `useOperations` shows all of them.

```tsx
import { useOperations } from "use-stellar"

export function Activity() {
  const { operations, loading, error } = useOperations({
    address: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <ul>
      {operations.map(op => (
        <li key={op.id}>
          {op.type} at {op.createdAt}
        </li>
      ))}
    </ul>
  )
}
```

## Parameters

| Parameter         | Type                | Required | Default                  | Description                                                                 |
| ----------------- | ------------------- | -------- | ------------------------ | --------------------------------------------------------------------------- |
| `address`         | `string \| null`    | No       | Connected wallet address | The account whose operations you want.                                      |
| `transactionHash` | `string \| null`    | No       | —                        | List the operations of this transaction instead. It wins over `address`.    |
| `limit`           | `number`            | No       | `10`                     | Operations per page.                                                        |
| `order`           | `"asc" \| "desc"`   | No       | `"desc"`                 | `"desc"` shows the newest first.                                            |
| `cursor`          | `string`            | No       | —                        | Start after this paging token.                                              |
| `maxRetries`      | `number`            | No       | `3`                      | Automatic retries on rate limits, server errors and network errors.         |

With no `address`, no `transactionHash` and no connected wallet, the hook does not fetch.

## Return values

| Property     | Type                    | Description                                                                 |
| ------------ | ----------------------- | --------------------------------------------------------------------------- |
| `operations` | `NormalizedOperation[]` | The current page. Empty while loading for the first time.                   |
| `loading`    | `boolean`               | `true` while a page is loading.                                             |
| `error`      | `StellarError \| null`  | The error if the last request failed, otherwise `null`.                     |
| `isStale`    | `boolean`               | `true` when `error` is set but `operations` still holds an earlier page.    |
| `refetch`    | `() => void`            | Loads the first page again.                                                 |
| `fetchNext`  | `() => Promise<void>`   | Loads the next page.                                                        |
| `fetchPrev`  | `() => Promise<void>`   | Loads the previous page.                                                    |
| `hasNext`    | `boolean`               | `true` when there is a next page.                                           |
| `hasPrev`    | `boolean`               | `true` when there is a previous page.                                       |

Each operation has `id`, `pagingToken`, `txHash`, `sourceAccount`, `createdAt`, `successful` and `raw`, the record exactly as Horizon returned it. The `type` field tells you which other fields it has:

| `type`                                                                  | Extra fields                                                                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `"payment"`                                                             | `from`, `to`, `amount`, `asset`                                                       |
| `"create_account"`                                                      | `funder`, `account`, `startingBalance`                                                |
| `"account_merge"`                                                       | `into`                                                                                |
| `"path_payment_strict_receive"`, `"path_payment_strict_send"`           | `from`, `to`, `amount`, `asset`, `sourceAmount`, `sourceAsset`                        |
| `"change_trust"`                                                        | `trustor`, `asset`, `liquidityPoolId`, `limit`, `removed`                             |
| `"manage_sell_offer"`, `"manage_buy_offer"`, `"create_passive_sell_offer"` | `offerId`, `amount`, `price`, `selling`, `buying`                                  |
| `"set_options"`                                                         | `homeDomain`, `masterKeyWeight`, `thresholds`, `signer`, `setFlags`, `clearFlags`     |
| `"invoke_host_function"`                                                | `function`, `contractId`, `parameters`, `balanceChanges`                              |
| `"unknown"`                                                             | `rawType`, the Horizon type. Read the other fields from `raw`.                        |

## Examples

### Example 1 — an activity feed with a line per type

TypeScript narrows each operation once you check `type`.

```tsx
import { useOperations, type NormalizedOperation } from "use-stellar"

function describe(op: NormalizedOperation): string {
  switch (op.type) {
    case "payment":
      return `Payment of ${op.amount} to ${op.to}`
    case "change_trust":
      return op.removed ? "Removed a trustline" : "Added a trustline"
    case "manage_sell_offer":
    case "manage_buy_offer":
    case "create_passive_sell_offer":
      return `Offer ${op.offerId} at ${op.price}`
    case "set_options":
      return "Changed account settings"
    case "invoke_host_function":
      return `Called contract ${op.contractId ?? "unknown"}`
    case "unknown":
      return `Other activity (${op.rawType})`
    default:
      return op.type
  }
}

export function ActivityFeed() {
  const { operations } = useOperations({
    address: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
  })

  return (
    <ul>
      {operations.map(op => (
        <li key={op.id}>{describe(op)}</li>
      ))}
    </ul>
  )
}
```

### Example 2 — paging through the history

`fetchNext` and `fetchPrev` keep the order you asked for in both directions.

```tsx
import { useOperations } from "use-stellar"

export function PagedActivity() {
  const { operations, fetchNext, fetchPrev, hasNext, hasPrev, loading } = useOperations({
    address: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
    limit: 5,
  })

  return (
    <div>
      <ul>
        {operations.map(op => (
          <li key={op.id}>{op.type}</li>
        ))}
      </ul>
      <button onClick={() => void fetchPrev()} disabled={!hasPrev || loading}>
        Newer
      </button>
      <button onClick={() => void fetchNext()} disabled={!hasNext || loading}>
        Older
      </button>
    </div>
  )
}
```

### Example 3 — the operations of one transaction

```tsx
import { useOperations } from "use-stellar"

export function TransactionDetails({ hash }: { hash: string }) {
  const { operations } = useOperations({ transactionHash: hash, order: "asc" })

  return (
    <ol>
      {operations.map(op => (
        <li key={op.id}>{op.type}</li>
      ))}
    </ol>
  )
}
```

### Example 4 — handling errors and retrying

```tsx
import { useOperations } from "use-stellar"

export function ActivityWithRetry() {
  const { operations, error, isStale, refetch } = useOperations()

  if (error && !isStale) {
    return (
      <div>
        <p>Could not load activity: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return (
    <div>
      {isStale && <p>Showing older data. Reconnecting...</p>}
      <ul>
        {operations.map(op => (
          <li key={op.id}>{op.type}</li>
        ))}
      </ul>
    </div>
  )
}
```

## TypeScript

```ts no-check
interface UseOperationsReturn {
  operations: NormalizedOperation[]
  loading: boolean
  error: StellarError | null
  isStale: boolean
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}
```

## Common errors

| Error code        | Cause                                                        | Fix                                                        |
| ----------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| `NOT_FOUND`       | The account or the transaction does not exist on this network. | Check the address or hash, and that you are on testnet.  |
| `RATE_LIMITED`    | Too many requests to Horizon.                                | The hook retries. Lower your refresh rate if it persists.  |
| `NETWORK_ERROR`   | The device is offline or Horizon cannot be reached.          | Call `refetch()` once the connection is back.              |

## Notes

- Components that ask for the same account, page size, order and cursor share one request and one cache entry.
- Operations of failed transactions are included. Check `successful`.
- New operation types appear as `type: "unknown"` instead of breaking your page. Their full record is in `raw`.
- The query part, `fetchOperationsPage` and `normalizeOperation`, is exported from `use-stellar/core` and has no React dependency.

## Related hooks

- [`usePayments`](./use-payments.md) — only the payment-type operations, with a direction.
- [`useTransactionHistory`](./use-transaction-history.md) — whole transactions instead of operations.
