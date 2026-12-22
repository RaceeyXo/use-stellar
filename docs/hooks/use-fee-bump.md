# useFeeBump

Wraps a signed transaction in a fee-bump transaction, pays the new fee from the connected wallet, and submits it.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useFeeBump } from "use-stellar"
```

## Basic usage

A fee-bump transaction takes a transaction someone has already signed and attaches a second, higher fee. The connected wallet pays that fee. The inner transaction is not changed.

You use it for two things:

- **Sponsoring.** Your user signs a transaction, and your app's account pays the fee.
- **Rescuing.** A transaction is stuck because its fee was too low. You bump it instead of rebuilding it.

```tsx
import { useFeeBump } from "use-stellar"

function BumpButton({ signedXdr }: { signedXdr: string }) {
  const { feeBump, loading, error, result } = useFeeBump()

  return (
    <div>
      <button disabled={loading} onClick={() => feeBump({ innerXdr: signedXdr, fee: "1000" })}>
        {loading ? "Submitting..." : "Pay the fee"}
      </button>
      {result && <p>Submitted: {result.hash}</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## Parameters

This hook takes no parameters. `feeBump()` takes a `FeeBumpOptions` object:

| Parameter       | Type     | Required | Default                       | Description                                                                                        |
| --------------- | -------- | -------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `innerXdr`      | `string` | Yes      | —                             | The signed transaction to wrap, as base64 envelope XDR.                                            |
| `fee`           | `string` | No       | —                             | The new fee rate in stroops **per operation**. Wins over `feeMultiplier`.                          |
| `feeMultiplier` | `number` | No       | `10`                          | Multiplies the network's current base fee to get the rate, when `fee` is not given.               |

The total fee is the rate times the inner transaction's operation count plus one. A rate of `1000` on a one-operation transaction costs at most 2000 stroops.

The rate must be at least:

- the inner transaction's own rate (its fee divided by its operation count), and
- the network minimum of 100 stroops.

A lower rate is refused with `FEE_TOO_LOW` before your wallet is asked to sign.

## Return values

| Property  | Type                                              | Description                                                                 |
| --------- | ------------------------------------------------- | --------------------------------------------------------------------------- |
| `feeBump` | `(options: FeeBumpOptions) => Promise<FeeBumpResult>` | Builds, signs and submits the fee bump. Throws on failure.              |
| `loading` | `boolean`                                         | `true` while a fee bump is in flight.                                       |
| `phase`   | `SubmissionPhase`                                 | `"building"`, `"signing"`, `"submitting"`, `"confirming"`, or `"idle"`.     |
| `error`   | `StellarError \| null`                            | The last failure, otherwise `null`.                                         |
| `result`  | `FeeBumpResult \| null`                           | `{ hash, innerHash, status }` of the last call.                             |
| `reset`   | `() => void`                                      | Clears `error`, `result` and `phase`.                                       |

### Which hash to look up

A fee bump has two hashes:

- `hash` is the **outer** fee-bump transaction. This is the one Horizon returns from `/transactions/{hash}` with the fee you paid. Pass it to `useTransaction`.
- `innerHash` is the **inner** transaction. It is the same hash the transaction had before it was wrapped. Horizon also answers for it, so a screen that already tracked the inner hash keeps working.

Use `hash` when you want to know what the bump cost. Use `innerHash` when you are following the original transaction.

## Examples

### Example 1 — sponsor a user's transaction

Your user signs a payment. Your app's wallet pays the fee.

```tsx
import { useFeeBump } from "use-stellar"

function Sponsor({ userSignedXdr }: { userSignedXdr: string }) {
  const { feeBump, result } = useFeeBump()

  async function sponsor() {
    const { hash, innerHash } = await feeBump({ innerXdr: userSignedXdr })
    console.log("fee bump", hash, "wraps", innerHash)
  }

  return (
    <div>
      <button onClick={sponsor}>Sponsor fee</button>
      {result && <p>Fee bump: {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — rescue a stuck transaction with a higher rate

```tsx
import { useFeeBump } from "use-stellar"

function Rescue({ stuckXdr }: { stuckXdr: string }) {
  const { feeBump, phase } = useFeeBump()

  return (
    <button onClick={() => feeBump({ innerXdr: stuckXdr, feeMultiplier: 50 })}>
      {phase === "signing" ? "Check your wallet..." : "Raise the fee"}
    </button>
  )
}
```

### Example 3 — handling errors

```tsx
import { useFeeBump, StellarError } from "use-stellar"

function BumpWithErrors({ signedXdr }: { signedXdr: string }) {
  const { feeBump, error } = useFeeBump()

  async function run() {
    try {
      await feeBump({ innerXdr: signedXdr, fee: "200" })
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "TX_TIMEOUT") {
        // Horizon gave up waiting. The bump may still land: poll err.hash.
        console.warn("pending", err.hash)
      }
    }
  }

  return (
    <div>
      <button onClick={run}>Bump</button>
      {error?.code === "FEE_TOO_LOW" && <p>{error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts no-check
interface FeeBumpOptions extends FeeOptions {
  innerXdr: string
}

interface FeeBumpResult {
  hash: string
  innerHash: string
  status: TransactionStatus
}

interface UseFeeBumpReturn {
  feeBump: (options: FeeBumpOptions) => Promise<FeeBumpResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: FeeBumpResult | null
  reset: () => void
}
```

## Common errors

| Error code              | Cause                                                                     | Fix                                                                    |
| ----------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `FEE_TOO_LOW`           | The rate is below the inner transaction's rate or 100 stroops.             | Pass a higher `fee`. The message says the minimum.                     |
| `VALIDATION_ERROR`      | `innerXdr` is malformed, unsigned, or is already a fee bump.              | Pass the signed inner transaction's envelope XDR.                      |
| `TX_EXPIRED`            | The inner transaction's time bounds have passed.                          | Build and sign the inner transaction again.                            |
| `WALLET_NOT_CONNECTED`  | No wallet is connected.                                                   | Call `connect()` from `useWallet` first.                               |
| `WRONG_NETWORK`         | The wallet is on a different network than `StellarProvider`.             | Switch the wallet to testnet.                                          |
| `NETWORK_ERROR`         | The device is offline.                                                    | Reconnect and try again. Nothing was signed.                           |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                                        | Nothing was submitted. Let the user try again.                         |
| `TX_TIMEOUT`            | Horizon returned 504. `err.hash` and `err.innerHash` are set.             | Poll `useTransaction(err.hash)` before resubmitting.                   |

## Notes

- A fee bump has no time bounds of its own. It is valid for as long as the inner transaction is, so the provider's `transactionTimeout` does not apply. An expired inner transaction is refused before signing.
- The inner transaction keeps its signatures. The connected wallet only signs the outer envelope.
- After success, the account caches of the fee payer and the inner source are invalidated.

### Wallet support

The library hands the fee-bump envelope to each adapter's `signTransaction` unchanged, so support depends on the wallet itself. None of the bundled adapters have been checked against a live wallet for this hook yet. Confirm yours on testnet before you rely on it.

| Adapter        | Status       | Notes                                                                    |
| -------------- | ------------ | ------------------------------------------------------------------------ |
| Freighter      | Not verified | Passes the XDR to `signTransaction`.                                     |
| Albedo         | Not verified | Passes the XDR to Albedo's `tx` intent.                                  |
| xBull          | Not verified | Passes the XDR to xBull's `sign`.                                        |
| Rabet          | Not verified | Passes the XDR to Rabet's `sign`.                                        |
| LOBSTR / WalletConnect | Not verified | Sent as a `stellar_signXDR` request.                             |
| HOT Wallet     | Not verified | Sent as `stellar:signTransaction`.                                       |
| Trezor         | Not verified | Trezor signs through `stellarSignTransaction`, which may not accept fee-bump envelopes. |

## Related hooks

- [`useSendPayment`](./use-send-payment.md) — build the transaction you later bump.
- [`useTransaction`](./use-transaction.md) — look up `hash` or `innerHash` after submitting.
- [`useFeeStats`](./use-fee-stats.md) — choose a rate from current network fees.
