# useToken

Reads a SEP-41 token's balance and its name, symbol and decimals, and provides `transfer`, `approve` and `allowance`.

SEP-41 is the standard interface of Soroban token contracts, including the contract behind every classic asset (the Stellar Asset Contract).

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
  if (error) return <p>{error.message}</p>
  if (!balance || !metadata) return <p>Connect a wallet to see your balance.</p>

  return (
    <p>
      {balance.formatted} {metadata.symbol}
    </p>
  )
}
```

## Parameters

| Parameter    | Type             | Required | Default          | Description                                                        |
| :----------- | :--------------- | :------- | :--------------- | :----------------------------------------------------------------- |
| `contractId` | `string`         | Yes      | —                | The token contract, a `C...` address.                              |
| `address`    | `string \| null` | No       | Connected wallet | Whose balance to read: an account (`G...`) or a contract (`C...`). |
| `staleTime`  | `number`         | No       | Provider default | How long the balance stays fresh, in ms.                           |
| `enabled`    | `boolean`        | No       | `true`           | Set to `false` to skip loading.                                    |

## Return values

| Property    | Type                                                                                                      | Description                                                                                                                                                                                                                                                                            |
| :---------- | :-------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `balance`   | `{ raw: bigint; formatted: string } \| null`                                                              | `raw` is in the token's smallest unit. `formatted` applies the decimals and keeps every decimal place. `null` until both the balance and the decimals have loaded, or when there is no address.                                                                                        |
| `metadata`  | `{ name: string; symbol: string; decimals: number } \| null`                                              | Cached for ten minutes, longer than the balance, and shared by every component reading the same token.                                                                                                                                                                                 |
| `loading`   | `boolean`                                                                                                 | `true` while the balance or the metadata is loading.                                                                                                                                                                                                                                   |
| `error`     | `StellarError \| null`                                                                                    | See [Errors](#errors).                                                                                                                                                                                                                                                                 |
| `refetch`   | `() => void`                                                                                              | Reloads the balance and the metadata.                                                                                                                                                                                                                                                  |
| `transfer`  | `(to: string, amount: string) => Promise<{ hash: string }>`                                               | Sends a decimal `amount`, such as `"10.5"`, from the connected account, then refreshes the balances of the sender and the recipient. `to` may be a `W...` muxed contract address when the token is a Stellar Asset Contract (CAP-84); the balance of its `C...` contract is refreshed. |
| `approve`   | `(spender: string, amount: string, options?: { expirationLedger?: number }) => Promise<{ hash: string }>` | Lets `spender` transfer up to `amount` from the connected account until `expirationLedger`, by default about one day (17,280 ledgers) from now. `"0"` removes an approval.                                                                                                             |
| `allowance` | `(spender: string, owner?: string) => Promise<{ raw: bigint; formatted: string }>`                        | How much `spender` may still transfer from `owner`, by default the connected account.                                                                                                                                                                                                  |

`transfer`, `approve` and `allowance` need the decimals, so they reject until `metadata` has loaded. `transfer` and `approve` sign and submit through the same path as [`useSorobanWrite`](./use-soroban-write.md).

## Amounts

Amounts are never floating point. `transfer("1.5")` on a token with 7 decimals sends exactly `15000000n`. An amount with more decimal places than the token has is rejected with a `VALIDATION_ERROR`, never rounded, so a typed amount is never changed without notice.

The conversions are exported for your own use:

```ts
import { formatTokenAmount, parseTokenAmount } from "use-stellar"

formatTokenAmount(15000000n, 7) // "1.5000000"
parseTokenAmount("1.5", 7) // 15000000n
```

## Examples

### Example 1 — a transfer form

```tsx
import { useState } from "react"
import { useToken } from "use-stellar"

function SendToken({ contractId }: { contractId: string }) {
  const { balance, metadata, transfer } = useToken({ contractId })
  const [to, setTo] = useState("")
  const [amount, setAmount] = useState("")
  const [status, setStatus] = useState("")

  async function send() {
    try {
      const { hash } = await transfer(to, amount)
      setStatus(`Sent. Transaction ${hash}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div>
      <p>
        Balance: {balance?.formatted ?? "…"} {metadata?.symbol}
      </p>
      <input value={to} onChange={e => setTo(e.target.value)} placeholder="G... or C..." />
      <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="1.5" />
      <button onClick={send} disabled={!metadata}>
        Send
      </button>
      <p>{status}</p>
    </div>
  )
}
```

The balance shown updates on its own after a successful transfer.

### Example 2 — approve a spender, then check the allowance

```tsx
import { useToken } from "use-stellar"

function ApproveDex({ contractId, dex }: { contractId: string; dex: string }) {
  const { approve, allowance } = useToken({ contractId })

  async function approveAndCheck() {
    await approve(dex, "100")
    const left = await allowance(dex)
    console.log(`The DEX may spend ${left.formatted}`)
  }

  return <button onClick={approveAndCheck}>Approve 100</button>
}
```

### Example 3 — without React

```ts
import { readTokenBalance, readTokenMetadata, formatTokenAmount } from "use-stellar/core"

const network = {
  sorobanUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
}
const contractId = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

const { decimals, symbol } = await readTokenMetadata(network, { contractId })
const raw = await readTokenBalance(network, {
  contractId,
  address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
})
console.log(`${formatTokenAmount(raw, decimals)} ${symbol}`)
```

## Errors

| Code                   | When                                                                                                                                                                                                     |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`     | The contract ID or an address is malformed, an amount is not a plain decimal number or has more decimal places than the token, a transfer amount is not above zero, or the decimals have not loaded yet. |
| `SIMULATION_FAILED`    | The contract is not a SEP-41 token: its `name`, `symbol` or `decimals` call fails or returns the wrong type. The message says so and names the contract.                                                 |
| `WALLET_NOT_CONNECTED` | `transfer` or `approve` without a connected wallet, or `allowance` with no owner and no wallet.                                                                                                          |
| `NETWORK_ERROR`        | The Soroban RPC server could not be reached. It is reported as is, not as "not a token".                                                                                                                 |

`transfer` and `approve` can also fail with any error [`useSorobanWrite`](./use-soroban-write.md) reports, such as `WALLET_REQUEST_REJECTED` or `TRANSACTION_FAILED`.

## Related hooks

- [`useSorobanWrite`](./use-soroban-write.md): call any contract method.
- [`useSorobanContract`](./use-soroban-contract.md): read any contract method.
- [`useBalance`](./use-balance.md): classic balances from Horizon.
