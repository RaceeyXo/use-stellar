# useToken

Reads a SEP-41 token's balance and metadata (`name`, `symbol`, `decimals`) and exposes `transfer` and `approve` write actions.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useToken } from "use-stellar"
```

## Basic usage

```tsx
import { useToken } from "use-stellar"

function TokenBalance({ contractId }: { contractId: string }) {
  const { balance, metadata, loading, error } = useToken({ contractId })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <p>
      {metadata?.symbol} balance: {balance?.formatted ?? "0"}
    </p>
  )
}
```

## Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `contractId` | `string` | Yes | — | The SEP-41 token contract ID (a C-prefixed 56-character Stellar address). |
| `address` | `string` | No | Connected wallet | The account whose balance to read. |
| `staleTime` | `number` | No | Provider default | Override the stale time for the balance query, in ms. |

## Return values

| Property | Type | Description |
| :--- | :--- | :--- |
| `balance` | `{ raw: bigint; formatted: string } \| null` | The balance as a raw bigint (smallest unit) and a formatted decimal string. `null` while loading or after an error. |
| `metadata` | `{ name: string; symbol: string; decimals: number } \| null` | The token's `name`, `symbol` and `decimals`. |
| `loading` | `boolean` | `true` while the balance or metadata is loading. |
| `error` | `StellarError \| null` | The failure, or `null`. |
| `refetch` | `() => void` | Re-fetches the balance and metadata. |
| `transfer` | `(to: string, amount: string) => Promise<{ hash: string }>` | Transfers `amount` (human-readable, e.g. `"10.5"`) to `to`. |
| `approve` | `(spender: string, amount: string) => Promise<{ hash: string }>` | Approves `spender` to transfer up to `amount` on the caller's behalf. |

## Examples

### Example 1 — the connected user's token balance

```tsx
import { useToken, useWallet } from "use-stellar"

function MyBalance({ contractId }: { contractId: string }) {
  const { address, connected } = useWallet()
  const { balance, metadata, loading } = useToken({ contractId, address })

  if (!connected) return <p>Connect a wallet to see your balance.</p>
  if (loading) return <p>Loading...</p>

  return (
    <p>
      {metadata?.symbol}: {balance?.formatted ?? "0"}
    </p>
  )
}
```

### Example 2 — transferring tokens

```tsx
import { useToken } from "use-stellar"

function Send({ contractId }: { contractId: string }) {
  const { transfer, loading, error } = useToken({ contractId })

  const onSend = async () => {
    const { hash } = await transfer("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", "10.5")
    console.log("Sent", hash)
  }

  if (error) return <p>Error: {error.message}</p>

  return <button onClick={onSend} disabled={loading}>Send 10.5</button>
}
```

### Example 3 — handling errors and retrying

```tsx
import { useToken } from "use-stellar"

function WithRetry({ contractId }: { contractId: string }) {
  const { metadata, error, refetch } = useToken({ contractId })

  if (error) {
    return (
      <div>
        <p>Something went wrong: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return <p>{metadata?.symbol ?? "loading..."}</p>
}
```

## TypeScript

```ts
interface UseTokenReturn {
  balance: { raw: bigint; formatted: string } | null
  metadata: { name: string; symbol: string; decimals: number } | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
  transfer: (to: string, amount: string) => Promise<{ hash: string }>
  approve: (spender: string, amount: string) => Promise<{ hash: string }>
}
```

## Common errors

| Error message | Cause | Fix |
| :--- | :--- | :--- |
| `Contract "..." does not appear to be a SEP-41 token` | The contract does not implement `symbol`/`decimals`, so it is not a SEP-41 token. | Verify the contract ID is correct for this network. |
| `Invalid contract ID "..."` | The id is not a C-prefixed 56-character Stellar address. | Check the contract address for this network. |
| `Wallet not connected` | A transfer or approve ran before a wallet was connected. | Call `connect()` from `useWallet` first. |

## Notes

- The balance is returned both as a raw bigint (the token's smallest unit) and as a formatted decimal string derived from `decimals`. No floating-point arithmetic is used, so very large values stay exact.
- `name`, `symbol` and `decimals` are cached longer than the balance, since they change rarely.
- A successful `transfer` invalidates the balance cache so the displayed balance refreshes.
- `amount` is a human-readable string (e.g. `"10.5"`) and is converted to raw units using the token's decimals.
- Every example uses testnet. Never hardcode a mainnet contract ID.

## Related hooks

- [`useSorobanContract`](./use-soroban-contract.md) — call any read-only Soroban contract function directly.
- [`useSendPayment`](./use-send-payment.md) — send a Stellar payment.
