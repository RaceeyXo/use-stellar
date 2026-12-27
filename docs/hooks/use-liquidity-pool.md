# useLiquidityPool

Reads an automated market maker (AMM) liquidity pool, and deposits into or withdraws from it with `useLiquidityPoolActions`.

A liquidity pool holds two assets, such as XLM and USDC. Traders swap against it, and the pool charges them a fee. When you deposit both assets, you receive pool shares. Your shares are your part of the pool. When you withdraw, you hand shares back and get both assets out, plus your part of the fees.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useLiquidityPool, useLiquidityPoolActions } from "use-stellar"
```

## Basic usage

This component reads a testnet pool and shows what it holds.

```tsx
import { useLiquidityPool } from "use-stellar"

const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"

function PoolReserves() {
  const { pool, loading, error } = useLiquidityPool(POOL_ID)

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>
  if (!pool) return null

  return (
    <ul>
      {pool.reserves.map(reserve => (
        <li key={reserve.asset}>
          {reserve.amount} {reserve.asset}
        </li>
      ))}
    </ul>
  )
}
```

## Parameters

### useLiquidityPool(poolId, options?)

| Parameter            | Type     | Required | Default          | Description                                                                     |
| -------------------- | -------- | -------- | ---------------- | ------------------------------------------------------------------------------- |
| `poolId`             | `string` | Yes      | —                | The pool's 64-character hex ID. An empty or blank string keeps the hook idle.   |
| `options.staleTime`  | `number` | No       | Provider setting | Milliseconds before the cached pool counts as stale, for this hook only.        |
| `options.maxRetries` | `number` | No       | `3`              | Automatic retries after a 429, a 5xx or a network error. `0` turns retries off. |

### useLiquidityPoolActions()

`useLiquidityPoolActions()` takes no parameters. Its two actions take the options below.

`deposit(options)` takes a `LiquidityPoolDepositOptions` object:

| Parameter       | Type                                 | Required | Default         | Description                                                                                        |
| --------------- | ------------------------------------ | -------- | --------------- | -------------------------------------------------------------------------------------------------- |
| `poolId`        | `string`                             | Yes      | —               | The pool to deposit into.                                                                          |
| `maxAmountA`    | `string`                             | Yes      | —               | The most of asset A you are willing to put in.                                                     |
| `maxAmountB`    | `string`                             | Yes      | —               | The most of asset B you are willing to put in.                                                     |
| `minPrice`      | `string \| { n: number; d: number }` | Yes      | —               | The lowest pool price you accept, as A per B. See [minPrice and maxPrice](#minprice-and-maxprice). |
| `maxPrice`      | `string \| { n: number; d: number }` | Yes      | —               | The highest pool price you accept, as A per B.                                                     |
| `fee`           | `string`                             | No       | —               | An explicit fee bid in stroops. Wins over `feeMultiplier`.                                         |
| `feeMultiplier` | `number`                             | No       | Library default | Multiplies the network's current base fee.                                                         |

`withdraw(options)` takes a `LiquidityPoolWithdrawOptions` object:

| Parameter       | Type     | Required | Default         | Description                                                |
| --------------- | -------- | -------- | --------------- | ---------------------------------------------------------- |
| `poolId`        | `string` | Yes      | —               | The pool to withdraw from.                                 |
| `amount`        | `string` | Yes      | —               | How many pool shares to hand back.                         |
| `minAmountA`    | `string` | Yes      | —               | The least of asset A you accept in return.                 |
| `minAmountB`    | `string` | Yes      | —               | The least of asset B you accept in return.                 |
| `fee`           | `string` | No       | —               | An explicit fee bid in stroops. Wins over `feeMultiplier`. |
| `feeMultiplier` | `number` | No       | Library default | Multiplies the network's current base fee.                 |

## Return values

### useLiquidityPool

| Property  | Type                    | Description                                              |
| --------- | ----------------------- | -------------------------------------------------------- |
| `pool`    | `LiquidityPool \| null` | The pool. `null` while idle, loading, or after an error. |
| `loading` | `boolean`               | `true` while the pool request is in flight.              |
| `error`   | `StellarError \| null`  | The error from the last request, otherwise `null`.       |
| `refetch` | `() => void`            | Fetches the pool again.                                  |

A `LiquidityPool` has these fields:

| Field              | Type                                  | Description                                                                                                                |
| ------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `id`               | `string`                              | The pool ID.                                                                                                               |
| `fee_bp`           | `number`                              | The fee traders pay, in basis points. `30` means 0.3%.                                                                     |
| `type`             | `string`                              | The pool type. Today this is always `"constant_product"`.                                                                  |
| `total_trustlines` | `string`                              | How many accounts have a trustline to this pool's shares.                                                                  |
| `total_shares`     | `string`                              | How many pool shares exist in total.                                                                                       |
| `reserves`         | `{ asset: string; amount: string }[]` | What the pool holds. The first entry is asset A, the second is asset B. `asset` is `"native"` for XLM, or `"CODE:ISSUER"`. |

### useLiquidityPoolActions

| Property   | Type                                                                            | Description                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `deposit`  | `(options: LiquidityPoolDepositOptions) => Promise<TransactionResult \| null>`  | Deposits both assets. Resolves to the result, or `null` on failure.                                                               |
| `withdraw` | `(options: LiquidityPoolWithdrawOptions) => Promise<TransactionResult \| null>` | Redeems pool shares. Resolves to the result, or `null` on failure.                                                                |
| `loading`  | `boolean`                                                                       | `true` while a call is building, signing or submitting.                                                                           |
| `error`    | `StellarError \| null`                                                          | The error from the last call, otherwise `null`.                                                                                   |
| `result`   | `TransactionResult \| null`                                                     | `{ hash, status: "success" }`. `status` is `"failed"` when the network rejected the transaction, and `"pending"` after a timeout. |
| `phase`    | `SubmissionPhase`                                                               | `"building"`, `"signing"`, `"submitting"`, `"confirming"`, or `"idle"` once the call settles.                                     |
| `reset`    | `() => void`                                                                    | Clears `error`, `result`, `loading` and `phase`.                                                                                  |

`deposit` and `withdraw` never throw. A failure resolves to `null` and sets `error`.

## Add a pool share trustline first

Your account must trust a pool's shares before its first deposit. `deposit` checks this against the account it already loads and refuses the deposit with `NO_TRUSTLINE` **before the wallet opens**, so you never sign a transaction that cannot succeed. You add it once per pool, and it locks 0.5 XLM of reserve while it exists.

`useAddTrustline` handles issued assets only, so build this one with `@stellar/stellar-sdk` and sign it with the connected wallet. A pool is identified by its two assets in order (XLM first, then the rest by code) and its fee, which is 30 basis points for every pool today.

```tsx
import {
  Asset,
  Horizon,
  LiquidityPoolAsset,
  LiquidityPoolFeeV18,
  Networks,
  Operation,
  TransactionBuilder,
  getLiquidityPoolId,
} from "@stellar/stellar-sdk"
import { getWalletAdapter, useWallet } from "use-stellar"

const server = new Horizon.Server("https://horizon-testnet.stellar.org")
const XLM = Asset.native()
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP")

function TrustPoolShares() {
  const { address, wallet } = useWallet()

  const trust = async () => {
    if (!address || !wallet) return
    const poolAsset = new LiquidityPoolAsset(XLM, USDC, LiquidityPoolFeeV18)
    const account = await server.loadAccount(address)
    const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.changeTrust({ asset: poolAsset }))
      .setTimeout(30)
      .build()
    const signed = await getWalletAdapter(wallet).signTransaction(tx.toXdr(), {
      address,
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
    })
    await server.submitTransaction(TransactionBuilder.fromXdr(signed, Networks.TESTNET))
    const poolId = getLiquidityPoolId("constant_product", poolAsset.getLiquidityPoolParameters())
    const hex = Array.from(poolId, byte => byte.toString(16).padStart(2, "0")).join("")
    console.log("Now trusting pool", hex)
  }

  return <button onClick={trust}>Trust the XLM/USDC pool</button>
}
```

You also need a trustline for each issued asset in the pool, such as USDC. Add those with [`useAddTrustline`](./use-add-trustline.md).

## minPrice and maxPrice

A deposit must add both assets in the ratio the pool already holds. That ratio is the pool's price, written as **asset A per asset B**.

Prices move while you sign. `minPrice` and `maxPrice` are the band you accept. If the pool's price is outside the band when your deposit reaches the ledger, the deposit fails and nothing moves.

Here is a worked example. The pool holds 1,000 XLM (asset A) and 250 USDC (asset B).

- The price is 1,000 ÷ 250 = **4** XLM per USDC.
- To accept a 5% move either way, pass `minPrice: "3.8"` and `maxPrice: "4.2"`.
- Pass `maxAmountA: "100"` and `maxAmountB: "25"`. At a price of 4, the pool takes all 100 XLM and all 25 USDC.
- If the price moved to 4.1 before your deposit lands, the pool still takes all 25 USDC but only 4.1 × 25 = 102.5 XLM, which is above your 100 XLM cap. So it takes 100 XLM and 100 ÷ 4.1 ≈ 24.39 USDC instead. You never put in more than either maximum.
- If the price moved to 4.5, it is above `maxPrice`. The deposit fails.

A wide band lands more often, but at a worse price. A narrow band protects the price, but fails more often on a busy pool.

Withdrawals have no price band. `minAmountA` and `minAmountB` play that role: if the shares would return less than either minimum, the withdrawal fails.

## Examples

### Example 1 — depositing with a 5% price band

Read the pool, work out its price, and deposit inside a 5% band.

```tsx
import { useLiquidityPool, useLiquidityPoolActions } from "use-stellar"

const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"

function Deposit() {
  const { pool } = useLiquidityPool(POOL_ID)
  const { deposit, loading, error, result } = useLiquidityPoolActions()

  if (!pool) return <p>Loading pool...</p>

  const [reserveA, reserveB] = pool.reserves
  const price = Number(reserveA.amount) / Number(reserveB.amount)

  const add = () =>
    deposit({
      poolId: POOL_ID,
      maxAmountA: "100",
      maxAmountB: (100 / price).toFixed(7),
      minPrice: (price * 0.95).toFixed(7),
      maxPrice: (price * 1.05).toFixed(7),
    })

  return (
    <div>
      <p>Pool price: {price.toFixed(7)} A per B</p>
      <button disabled={loading} onClick={add}>
        {loading ? "Depositing..." : "Deposit"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Deposited. Hash: {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — withdrawing shares

Hand back 5 shares and accept no less than 1 of asset A and 2 of asset B.

```tsx
import { useLiquidityPoolActions } from "use-stellar"

const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"

function Withdraw() {
  const { withdraw, loading, phase, result } = useLiquidityPoolActions()

  const label =
    phase === "signing" ? "Check your wallet..." : loading ? "Working..." : "Withdraw 5 shares"

  return (
    <div>
      <button
        disabled={loading}
        onClick={() => withdraw({ poolId: POOL_ID, amount: "5", minAmountA: "1", minAmountB: "2" })}
      >
        {label}
      </button>
      {result && <p>Status: {result.status}</p>}
    </div>
  )
}
```

### Example 3 — showing the pool's details

```tsx
import { useLiquidityPool } from "use-stellar"

const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"

function PoolDetails() {
  const { pool, refetch } = useLiquidityPool(POOL_ID, { staleTime: 30_000 })

  if (!pool) return null

  return (
    <dl>
      <dt>Trading fee</dt>
      <dd>{pool.fee_bp / 100}%</dd>
      <dt>Total shares</dt>
      <dd>{pool.total_shares}</dd>
      <dt>Accounts holding shares</dt>
      <dd>{pool.total_trustlines}</dd>
      <dd>
        <button onClick={refetch}>Refresh</button>
      </dd>
    </dl>
  )
}
```

### Example 4 — handling errors

```tsx
import { useLiquidityPoolActions } from "use-stellar"

const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"

function SafeDeposit() {
  const { deposit, error, result, reset } = useLiquidityPoolActions()

  const add = () =>
    deposit({
      poolId: POOL_ID,
      maxAmountA: "10",
      maxAmountB: "25",
      minPrice: "0.38",
      maxPrice: "0.42",
    })

  if (error?.code === "NO_TRUSTLINE")
    return <p>Add a trustline to the pool shares, then try again.</p>
  if (error?.code === "TX_TIMEOUT") return <p>Still unknown. Check transaction {result?.hash}.</p>

  if (error) {
    return (
      <div>
        <p>Deposit failed: {error.message}</p>
        <button onClick={reset}>Dismiss</button>
      </div>
    )
  }

  return <button onClick={add}>Deposit</button>
}
```

## TypeScript

```ts
import type { FeeOptions, StellarError, SubmissionPhase, TransactionResult } from "use-stellar"

interface LiquidityPool {
  id: string
  fee_bp: number
  type: string
  total_trustlines: string
  total_shares: string
  reserves: { asset: string; amount: string }[]
}

interface UseLiquidityPoolOptions {
  staleTime?: number
  maxRetries?: number
}

interface UseLiquidityPoolReturn {
  pool: LiquidityPool | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}

interface LiquidityPoolDepositOptions extends FeeOptions {
  poolId: string
  maxAmountA: string
  maxAmountB: string
  minPrice: string | { n: number; d: number }
  maxPrice: string | { n: number; d: number }
}

interface LiquidityPoolWithdrawOptions extends FeeOptions {
  poolId: string
  amount: string
  minAmountA: string
  minAmountB: string
}

interface UseLiquidityPoolActionsReturn {
  deposit: (options: LiquidityPoolDepositOptions) => Promise<TransactionResult | null>
  withdraw: (options: LiquidityPoolWithdrawOptions) => Promise<TransactionResult | null>
  loading: boolean
  error: StellarError | null
  result: TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}
```

## Common errors

| Error code             | Cause                                                                                                                                                                 | Fix                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `NOT_FOUND`            | No pool has this ID on this network.                                                                                                                                  | Check the ID, and that the provider is on testnet.                                                   |
| `RATE_LIMITED`         | Horizon answered with a 429.                                                                                                                                          | The hook retries up to `maxRetries` times. Wait and call `refetch()` after that.                     |
| `WALLET_NOT_CONNECTED` | `deposit` or `withdraw` ran before a wallet was connected.                                                                                                            | Call `connect()` from `useWallet` first.                                                             |
| `WRONG_NETWORK`        | The wallet is on a different network from the provider.                                                                                                               | Switch the wallet to testnet.                                                                        |
| `VALIDATION_ERROR`     | `deposit` or `withdraw` ran during server rendering.                                                                                                                  | Call them from a client-side event handler, inside a `"use client"` component.                       |
| `NETWORK_ERROR`        | You are offline, or Horizon could not be reached. Nothing was signed.                                                                                                 | Reconnect and try again.                                                                             |
| `NO_TRUSTLINE`         | A deposit was refused before signing because the account has no trustline to the pool shares, or one of the pool's assets; the network's `op_no_trust` maps here too. | Add the trustlines first. See [Add a pool share trustline first](#add-a-pool-share-trustline-first). |
| `INSUFFICIENT_BALANCE` | The account holds less than the deposit needs, or fewer shares than `amount`.                                                                                         | Lower the amounts.                                                                                   |
| `TRANSACTION_FAILED`   | The pool price left your `minPrice`–`maxPrice` band, or a withdrawal fell below a minimum. `result.status` is `"failed"`.                                             | Read the pool again, then widen the band or lower the minimums.                                      |
| `TX_TIMEOUT`           | Horizon timed out before it confirmed the transaction. `result.status` is `"pending"`.                                                                                | Look up `result.hash` with `useTransaction` before you try again.                                    |

## Notes

- Hooks that ask for the same pool share one cached request.
- After a successful deposit or withdrawal, the account and the pool are marked stale. A mounted `useBalance` or `useLiquidityPool` reloads.
- The pool's price is a ratio of its reserves. Example 1 uses `Number` to show it. Use exact fractions if you need precise amounts.
- Testnet is reset from time to time. A pool ID that worked last month may no longer exist. Find a current one on Horizon's `/liquidity_pools` endpoint.
- Every example on this page uses testnet.

## Related hooks

- [`useAddTrustline`](./use-add-trustline.md) — trust each issued asset in the pool.
- [`useBalance`](./use-balance.md) — show your pool shares and assets after a deposit.
- [`useTransaction`](./use-transaction.md) — follow a hash after a `TX_TIMEOUT`.
- [`useLiquidityPool` for Vue](../vue/use-liquidity-pool.md) — the same hooks as Vue composables.
