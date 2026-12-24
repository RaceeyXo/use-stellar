# useContractData

Reads one entry from a Soroban contract's storage, with no method call, and returns its value and the ledger it expires at.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useContractData } from "use-stellar"
```

## Basic usage

```tsx
import { useContractData } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

const COUNTER_KEY = xdr.ScVal.scvSymbol("COUNTER")

function Counter({ contractId }: { contractId: string }) {
  const { data, loading, error } = useContractData<number>({
    contractId,
    key: COUNTER_KEY,
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>
  if (!data) return <p>The counter has not been set yet.</p>

  return (
    <p>
      Count: {data.value} (live until ledger {data.liveUntilLedger ?? "unknown"})
    </p>
  )
}
```

## Why read storage directly

[`useSorobanContract`](./use-soroban-contract.md) reads state by simulating a call to one of the contract's functions. That only works if the contract has a function that returns the value you need.

Every value a contract stores sits in a ledger entry under a key. This hook asks the RPC for that entry directly. It works for values that have no getter, and it costs no simulation.

Each entry also has an expiry. Soroban charges rent for storage. When the rent runs out, the entry stops being live. `liveUntilLedger` tells you the last ledger it is live for, so your app can warn before data is archived.

## The key is an `xdr.ScVal`

A contract stores each value under a typed key. `Symbol`, `String`, and `Address` are three different types, even though all three look like a JavaScript string. So you pass the key as an `xdr.ScVal`, and the type is explicit:

```ts
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk"

// A symbol key, the most common form
xdr.ScVal.scvSymbol("COUNTER")

// A key that is an enum variant with a value, such as Balance(Address)
xdr.ScVal.scvVec([
  xdr.ScVal.scvSymbol("Balance"),
  new Address("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5").toScVal(),
])

// A number key with an explicit width
nativeToScVal(7, { type: "u32" })
```

The key must match the one the contract used when it wrote the value. Read the contract's source to find it.

## Persistent and temporary storage

A contract writes each entry with a durability.

| Durability     | What happens when it expires                                                        |
| -------------- | ----------------------------------------------------------------------------------- |
| `"persistent"` | The entry is archived. Anyone can restore it with a `RestoreFootprint` transaction. |
| `"temporary"`  | The entry is deleted for good.                                                      |

The same key can exist in both. They are separate entries, so pass the durability the contract wrote with. The default is `"persistent"`.

Instance storage is not read by this hook. It lives inside the contract instance entry, not under its own key.

## Parameters

| Parameter    | Type                          | Required | Default        | Description                                                                                    |
| ------------ | ----------------------------- | -------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `contractId` | `string`                      | Yes      | —              | The contract's C-prefixed address. An empty string skips the request.                          |
| `key`        | `xdr.ScVal`                   | Yes      | —              | The storage key.                                                                               |
| `durability` | `"persistent" \| "temporary"` | No       | `"persistent"` | Which storage the entry lives in.                                                              |
| `staleTime`  | `number`                      | No       | Provider value | How long, in milliseconds, a cached entry counts as fresh.                                     |
| `maxRetries` | `number`                      | No       | `3`            | Automatic retries after a rate limit, a server error or a network failure. `0` turns them off. |

## Return values

| Property  | Type                           | Description                                                                         |
| --------- | ------------------------------ | ----------------------------------------------------------------------------------- |
| `data`    | `ContractDataEntry<T> \| null` | The entry. `null` while loading, on error, or when no entry exists for the key.     |
| `loading` | `boolean`                      | `true` while the request is in flight.                                              |
| `error`   | `StellarError \| null`         | The error if the request failed, otherwise `null`. A missing entry is not an error. |
| `refetch` | `() => void`                   | Re-reads the entry.                                                                 |

`data` has three fields:

| Field                | Type             | Description                                                                         |
| -------------------- | ---------------- | ----------------------------------------------------------------------------------- |
| `value`              | `T`              | The stored value, decoded with `scValToNative`. An `i128` comes back as a `bigint`. |
| `liveUntilLedger`    | `number \| null` | The last ledger the entry is live for. `null` if the RPC does not report it.        |
| `lastModifiedLedger` | `number \| null` | The ledger that last changed the entry. `null` if the RPC does not report it.       |

## Examples

### Example 1 — read a persistent value

A token contract that keeps each balance under a `Balance(Address)` key, the layout of the Soroban token example.

```tsx
import { useContractData } from "use-stellar"
import { Address, xdr } from "@stellar/stellar-sdk"

function StoredBalance({ contractId, holder }: { contractId: string; holder: string }) {
  const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Balance"), new Address(holder).toScVal()])
  const { data, loading } = useContractData<bigint>({ contractId, key })

  if (loading) return <p>Loading...</p>
  if (!data) return <p>No balance stored for this holder.</p>

  return <p>Balance: {data.value.toString()}</p>
}
```

### Example 2 — read a temporary entry and warn before it expires

Compare `liveUntilLedger` with the latest ledger to see how long an entry has left. A ledger closes about every five seconds.

```tsx
import { useContractData } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

const NONCE_KEY = xdr.ScVal.scvSymbol("NONCE")

function NonceExpiry({ contractId, latestLedger }: { contractId: string; latestLedger: number }) {
  const { data } = useContractData<bigint>({
    contractId,
    key: NONCE_KEY,
    durability: "temporary",
  })

  if (!data) return <p>No nonce is stored.</p>
  if (data.liveUntilLedger === null) return <p>Nonce: {data.value.toString()}</p>

  const ledgersLeft = data.liveUntilLedger - latestLedger
  const minutesLeft = Math.round((ledgersLeft * 5) / 60)

  return (
    <p>
      Nonce {data.value.toString()} expires in about {minutesLeft} minutes.
    </p>
  )
}
```

### Example 3 — tell a missing entry from an error

A missing entry gives `data: null` and `error: null`. Only a failed request sets `error`.

```tsx
import { useContractData } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

const OWNER_KEY = xdr.ScVal.scvSymbol("OWNER")

function Owner({ contractId }: { contractId: string }) {
  const { data, loading, error, refetch } = useContractData<string>({
    contractId,
    key: OWNER_KEY,
  })

  if (loading) return <p>Loading...</p>

  if (error) {
    return (
      <div>
        <p>
          {error.code === "VALIDATION_ERROR" ? "Check the contract ID: " : "Request failed: "}
          {error.message}
        </p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  if (!data) return <p>This contract has no owner set, or the entry has expired.</p>

  return <p>Owner: {data.value}</p>
}
```

## TypeScript

```ts
import type { xdr } from "@stellar/stellar-sdk"
import type { StellarError } from "use-stellar"

type ContractDataDurability = "persistent" | "temporary"

interface ContractDataOptions {
  contractId: string
  key: xdr.ScVal
  durability?: ContractDataDurability
}

interface ContractDataEntry<T = unknown> {
  value: T
  liveUntilLedger: number | null
  lastModifiedLedger: number | null
}

interface UseContractDataReturn<T = unknown> {
  data: ContractDataEntry<T> | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}
```

`T` is not checked at runtime. It only tells TypeScript what you expect `value` to be.

## Common errors

| Error code         | Cause                                                                      | Fix                                                                    |
| ------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `VALIDATION_ERROR` | `contractId` is not a C-prefixed 56-character address.                     | Pass the contract's address, not a `G...` account or a WASM hash.      |
| `VALIDATION_ERROR` | `key` is not an `xdr.ScVal`.                                               | Wrap the key, for example `xdr.ScVal.scvSymbol("COUNTER")`.            |
| `VALIDATION_ERROR` | `durability` is not `"persistent"` or `"temporary"`.                       | Pass one of the two values.                                            |
| `VALIDATION_ERROR` | No Soroban RPC URL is configured, which is the default on mainnet.         | Set `networkConfig.sorobanUrl` on `StellarProvider`.                   |
| `RATE_LIMITED`     | The RPC rate-limited the request.                                          | The hook retries on its own. Raise `staleTime` to make fewer requests. |
| `NETWORK_ERROR`    | The RPC could not be reached.                                              | Check the connection and the RPC URL, then call `refetch()`.           |
| `data` is `null`   | No entry exists for this key and durability, or a temporary entry expired. | Check the key and durability against the contract's source.            |

## Notes

- Components that read the same contract, key and durability share one cache entry and one request. Keys are compared by their XDR, so two `xdr.ScVal` objects built the same way count as the same key.
- An archived persistent entry is not returned. Restore it with a `RestoreFootprint` transaction, then call `refetch()`.
- The hook only reads. To change a stored value, call a contract function with [`useSorobanWrite`](./use-soroban-write.md).
- `getContractData` from `use-stellar/core` does the same read without React, for use in a server or another framework.

## Related hooks

- [`useSorobanContract`](./use-soroban-contract.md) — reads state through a contract function instead of a storage key.
- [`useSorobanWrite`](./use-soroban-write.md) — calls a function that changes contract state.
- [`useContractEvents`](./use-contract-events.md) — follows the events a contract emits.
