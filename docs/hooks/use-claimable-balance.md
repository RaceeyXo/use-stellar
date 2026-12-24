# useClaimableBalance

Fetches the claimable balances a Stellar account can claim, one page at a time, with typed claim conditions.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useClaimableBalance } from "use-stellar"
```

## Basic usage

```tsx
import { useClaimableBalance } from "use-stellar"

function ClaimableBalanceList() {
  const { balances, loading, error } = useClaimableBalance()

  if (loading) return <p>Loading claimable balances…</p>
  if (error) return <p>Error: {error.message}</p>
  if (balances.length === 0) return <p>No claimable balances found.</p>

  return (
    <ul>
      {balances.map(b => (
        <li key={b.id}>
          {b.amount} {b.asset}
        </li>
      ))}
    </ul>
  )
}
```

## Parameters

| Parameter    | Type             | Required | Default                  | Description                                                                                           |
| :----------- | :--------------- | :------- | :----------------------- | :---------------------------------------------------------------------------------------------------- |
| `address`    | `string \| null` | No       | Connected wallet address | The Stellar address to query claimable balances for. Defaults to the address of the connected wallet. |
| `limit`      | `number`         | No       | `10`                     | Balances per page, 1–199. An invalid value falls back to `10`.                                        |
| `staleTime`  | `number`         | No       | Provider default         | How long, in ms, a cached page counts as fresh.                                                       |
| `maxRetries` | `number`         | No       | `3`                      | Retries after a rate limit or server error. `0` disables retrying.                                    |

When `address` is `null` and no wallet is connected, the hook returns an empty `balances` array and does nothing.

## Return values

| Property    | Type                   | Description                                                                                                                        |
| :---------- | :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| `balances`  | `ClaimableBalance[]`   | The balances on the current page. Empty while the first page loads, or when none exist. A failed refresh keeps the last good page. |
| `loading`   | `boolean`              | `true` while the current page, or the page being moved to, loads.                                                                  |
| `error`     | `StellarError \| null` | Set when a fetch or a page move fails. `null` on success and when the account simply has no claimable balances.                    |
| `isStale`   | `boolean`              | `true` when `error` is set while `balances` still holds the last good page.                                                        |
| `refetch`   | `() => void`           | Refetches the current page.                                                                                                        |
| `fetchNext` | `() => Promise<void>`  | Moves to the next page. Resolves once it has loaded or failed. Does nothing on the last page.                                      |
| `fetchPrev` | `() => Promise<void>`  | Moves to the previous page. Does nothing on the first page.                                                                        |
| `hasNext`   | `boolean`              | Another page follows this one.                                                                                                     |
| `hasPrev`   | `boolean`              | A page comes before this one.                                                                                                      |

### `ClaimableBalance` shape

| Field              | Type                         | Description                                                                                         |
| :----------------- | :--------------------------- | :-------------------------------------------------------------------------------------------------- |
| `id`               | `string`                     | The unique balance ID on the ledger.                                                                |
| `asset`            | `string`                     | The asset in Stellar's canonical `CODE:ISSUER` format, or `"native"` for XLM.                       |
| `amount`           | `string`                     | The claimable amount, as a string.                                                                  |
| `claimants`        | `ClaimableBalanceClaimant[]` | The list of accounts that can claim this balance and their predicates.                              |
| `sponsor`          | `string \| undefined`        | The account that created the claimable balance, if recorded.                                        |
| `lastModifiedTime` | `string \| undefined`        | Close time of the ledger that last changed the balance. Used as the start of a `rel_before` window. |

### `ClaimableBalanceClaimant` shape

| Field         | Type             | Description                                                                                  |
| :------------ | :--------------- | :------------------------------------------------------------------------------------------- |
| `destination` | `string`         | The Stellar address that is allowed to claim this balance.                                   |
| `predicate`   | `ClaimPredicate` | When the claim is valid, in Horizon's JSON shape. See [Claim predicates](#claim-predicates). |

### Claim predicates

`ClaimPredicate` is a recursive union. `and` and `or` hold two predicates; `not` holds one.

| Shape                                               | Claimable when                                                                                                                                             |
| :-------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ unconditional: true }`                           | Always.                                                                                                                                                    |
| `{ abs_before: string; abs_before_epoch?: string }` | Before this time. `abs_before` is RFC 3339; `abs_before_epoch` (seconds) is exact even for far-future limits and is preferred when present.                |
| `{ rel_before: string }`                            | Within this many seconds of the balance being created. The network turns this into `abs_before` when the balance is created, so Horizon rarely returns it. |
| `{ not: ClaimPredicate }`                           | The inner predicate is false. `{ not: { abs_before: T } }` means "from T onwards".                                                                         |
| `{ and: ClaimPredicate[] }`                         | Both predicates are true.                                                                                                                                  |
| `{ or: ClaimPredicate[] }`                          | Either predicate is true.                                                                                                                                  |

### `isClaimable(balance, address, now?)`

A pure helper that evaluates the claimant's predicate locally. `now` is a `Date` or epoch milliseconds and defaults to the current time.

```ts
import { isClaimable, type ClaimableBalance } from "use-stellar"

const ready = balances.filter((b: ClaimableBalance) => isClaimable(b, myAddress))
```

It returns `false` when `address` is not a claimant, for a `rel_before` without `lastModifiedTime`, for a time it cannot read, and for a predicate shape it does not know. The network has the final say: a claim submitted right at a time limit can still fail.

## Examples

### Example 1 — list claimable balances for the connected wallet

```tsx
import { useClaimableBalance } from "use-stellar"

function MyClaimableBalances() {
  const { balances, loading, error } = useClaimableBalance()

  if (loading) return <p>Loading…</p>
  if (error) return <p>Error: {error.message}</p>

  if (balances.length === 0) {
    return <p>You have no claimable balances on this network.</p>
  }

  return (
    <div>
      <h3>Claimable Balances</h3>
      <ul>
        {balances.map(b => (
          <li key={b.id}>
            <strong>{b.amount}</strong> {b.asset}
            {b.sponsor && <span> (sponsored by {b.sponsor.slice(0, 8)}…)</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
```

### Example 2 — query a specific address

Pass an explicit `address` to check claimable balances for any account, not just the connected wallet.

```tsx
import { useClaimableBalance } from "use-stellar"

function AddressClaimableBalances() {
  const { balances, loading, error } = useClaimableBalance({
    address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
  })

  if (loading) return <p>Loading…</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <ul>
      {balances.map(b => (
        <li key={b.id}>
          {b.amount} {b.asset}
        </li>
      ))}
    </ul>
  )
}
```

### Example 3 — paging and showing what can be claimed now

```tsx
import { isClaimable, useClaimableBalance, useWallet } from "use-stellar"

function PagedClaimableBalances() {
  const { address } = useWallet()
  const { balances, hasNext, hasPrev, fetchNext, fetchPrev, loading } = useClaimableBalance({
    limit: 20,
  })

  return (
    <div>
      <ul>
        {balances.map(b => (
          <li key={b.id}>
            {b.amount} {b.asset}{" "}
            {address && isClaimable(b, address) ? "· claimable now" : "· not yet"}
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

### Example 4 — handling errors and retrying

```tsx
import { useClaimableBalance } from "use-stellar"

function ClaimableBalancesWithRetry() {
  const { balances, loading, error, refetch } = useClaimableBalance()

  if (loading) return <p>Loading…</p>

  if (error) {
    return (
      <div>
        <p>Could not load claimable balances: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return (
    <div>
      {balances.length === 0 ? (
        <p>No claimable balances.</p>
      ) : (
        <ul>
          {balances.map(b => (
            <li key={b.id}>
              {b.amount} {b.asset}
            </li>
          ))}
        </ul>
      )}
      <button onClick={refetch}>Refresh</button>
    </div>
  )
}
```

## TypeScript

```ts
type ClaimPredicate =
  | { unconditional: true }
  | { and: ClaimPredicate[] }
  | { or: ClaimPredicate[] }
  | { not: ClaimPredicate }
  | { abs_before: string; abs_before_epoch?: string }
  | { rel_before: string }

interface ClaimableBalanceClaimant {
  destination: string
  predicate: ClaimPredicate
}

interface ClaimableBalance {
  id: string
  asset: string
  amount: string
  claimants: ClaimableBalanceClaimant[]
  sponsor?: string
  lastModifiedTime?: string
}

interface UseClaimableBalanceOptions {
  address?: string | null
  limit?: number
  staleTime?: number
  maxRetries?: number
}

interface UseClaimableBalanceReturn {
  balances: ClaimableBalance[]
  loading: boolean
  error: StellarError | null
  isStale: boolean
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

declare function isClaimable(
  balance: ClaimableBalance,
  address: string,
  now?: Date | number
): boolean
```

## Common errors

| Error code      | Cause                                                       | Fix                                                           |
| :-------------- | :---------------------------------------------------------- | :------------------------------------------------------------ |
| `NETWORK_ERROR` | Horizon was unreachable — offline, DNS failure, or timeout. | Check the network connection and call `refetch()` to retry.   |
| `RATE_LIMITED`  | Horizon returned a 429.                                     | Wait before calling `refetch()`. Do not poll in a tight loop. |

**Note:** a Horizon 404 for an account with no claimable balances is not surfaced as an error. The hook converts it into an empty `balances` array and leaves `error` as `null`.

## Notes

- The hook fetches automatically on mount. Changing `address`, `limit` or the active network goes back to the first page; the previous account's balances are never shown for the new one.
- Each page is cached under its own key (address, page size, direction and cursor), so pages are shared between hook instances. Moving pages keeps the current page on screen until the next one has loaded.
- Paging is cursor-based and over-fetches by one record, so `hasNext` is exact and no balance is skipped or repeated at a page boundary. If every balance after the cursor has been claimed in the meantime, the first page is shown.
- A successful write that touches the account (a payment, trustline, offer, pool or contract call) marks every cached page of its claimable balances stale. See [Caching](../guides/caching.md#cache-invalidation).
- `fetchClaimableBalancePage(networkConfig, { address, limit, cursor, direction })` is the framework-free fetcher behind the hook. `fetchClaimableBalance` still returns the first page as a plain array.
- The Vue `useClaimableBalance` composable takes the same options and returns the same fields as refs.
- `balances` is always an array — never `null`. Check `balances.length === 0` rather than checking for `null`.
- The `asset` field is the raw Horizon string (e.g. `"USDC:GBEQQBQZ7YLVNCW6IVJ4H2JCKV3GDGGTURZIBDCHB2SEBXDFJJZPV5VV"` or `"native"`). It is not normalized into the `Asset` union type used by other hooks. Parse it yourself if you need the code and issuer separately.
- Predicates keep Horizon's JSON shape, typed as `ClaimPredicate`. See the [Stellar claimable balances guide](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) for how they are built.
- The hook does not provide a claim action. Claiming a claimable balance is a transaction operation — raise a request or contribute a `useClaimBalance` mutation hook if you need that functionality.

## Related hooks

- [`useBalance`](./use-balance.md) — Fetches the regular (non-claimable) balances held by an account.
- [`useAccount`](./use-account.md) — Fetches full account detail including subentry count, which reflects trustlines and other ledger entries.
