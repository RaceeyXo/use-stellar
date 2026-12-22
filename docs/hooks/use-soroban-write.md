# `useSorobanWrite`

Invoke, sign, and submit a Soroban contract call. This hook orchestrates the full five-step lifecycle required to mutate contract state on the Stellar network:

1. **Build**: Constructs the invocation transaction.
2. **Simulate**: Runs the transaction against the Soroban RPC to calculate the resource footprint and fee.
3. **Assemble**: Merges the simulation's `minResourceFee` and footprint into the transaction.
4. **Sign**: Prompts the user's connected wallet adapter to sign the payload.
5. **Send & Poll**: Submits the transaction to the network and polls until execution completes.

> **Authorization from other accounts:** some calls also need the approval of an account other than the one paying, such as the other side of an atomic swap. See [Calls that need another account to sign](#calls-that-need-another-account-to-sign).

## Usage

```tsx
import { StellarError, useSorobanWrite } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

function Counter() {
  const { invoke, loading, error, result } = useSorobanWrite<number>()

  const handleIncrement = async () => {
    try {
      const { hash, result: newCount } = await invoke({
        contractId: "CAC...",
        method: "increment",
        args: [xdr.ScVal.scvU32(1)],
        fee: "100", // Optional inclusion fee (resource fee is calculated automatically)
        timeout: 30000 // Poll timeout in ms
      })
      console.log(`Success! Hash: ${hash}, New Count: ${newCount}`)
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "RESTORE_PREAMBLE_REQUIRED") {
        console.error("Contract state is archived. A RestoreFootprint transaction must be submitted first.")
      } else if (err.code === "TX_TIMEOUT") {
        console.warn(`Polling timed out, but transaction ${err.hash} might still land.`)
      }
    }
  }

  return (
    <div>
      <button onClick={handleIncrement} disabled={loading}>
        {loading ? "Incrementing..." : "Increment"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Count updated to: {result.result}</p>}
    </div>
  )
}
```

## Submission phase

`useSorobanWrite` reports which step a submission is on through `phase`, the same field `useSendPayment` returns:

| `phase` | Meaning |
| :--- | :--- |
| `"idle"` | Nothing in flight. Also the value after success, failure, and `reset()`. |
| `"building"` | Loading the account, fees, simulating the call, and building the transaction. |
| `"signing"` | Waiting for the wallet. Show "Check your wallet" here. |
| `"submitting"` | Sending the signed transaction. |
| `"confirming"` | Polling the RPC for the result of the sent transaction. |

```tsx
const { invoke, phase } = useSorobanWrite()
const label = phase === "signing" ? "Check your wallet…" : phase === "idle" ? "Call contract" : "Working…"
```

A rejected signature returns `phase` to `"idle"`. Only the latest call moves `phase`: a call abandoned by `reset()` or replaced by a newer call is ignored. The Vue composable exposes the same `phase` as a `Ref<SubmissionPhase>`.

## Calls that need another account to sign

A contract can require approval from several accounts. For example, a swap moves tokens out of two accounts, so both must agree. The connected wallet signs the transaction itself. Every other account signs an **authorization entry**: a signed approval of just that call.

After simulating, `invoke()` finds the entries that belong to an account other than the connected wallet. For each one it:

1. calls your `signAuthEntry` callback, if you passed one;
2. otherwise asks the connected wallet, when its adapter supports `signAuthEntry` (Freighter does) and holds that account's key;
3. otherwise records the account as missing.

If any account is missing, `invoke()` throws `SIGNING_FAILED` before anything is signed or sent. The message names every missing account, and `err.missingSigners` lists them.

Once every entry is signed, the call is simulated again, because checking the signatures changes the resource fee. Calls with no extra signer skip all of this and behave exactly as before.

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `signAuthEntry` | `AuthEntrySigner` | — | Signs one entry. Resolve with the signed entry (or its base64 XDR), or `null` to let the wallet try. |
| `authEntryExpiryLedgers` | `number` | `60` | Ledgers each signature stays valid, about five seconds each. Keep it short so a signature cannot be replayed later. |

### Two-party example

Alice is connected in her wallet and pays the fee. Bob's approval comes from your backend, which holds Bob's testnet key. Every address here is a testnet address.

```tsx
import { useSorobanWrite, type AuthEntrySignRequest } from "use-stellar"
import { Address, nativeToScVal } from "@stellar/stellar-sdk"

// A swap contract deployed on testnet.
const SWAP_CONTRACT = "CAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQTD2L"
const BOB = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57"

// Bob's side. Your server checks the call and returns the signed entry as base64 XDR.
async function signForBob(request: AuthEntrySignRequest): Promise<string | null> {
  if (request.address !== BOB) return null
  const response = await fetch("/api/sign-auth-entry", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      entry: request.entry.toXDR("base64"),
      validUntilLedgerSeq: request.validUntilLedgerSeq,
      networkPassphrase: request.networkPassphrase,
    }),
  })
  const { signedEntry } = (await response.json()) as { signedEntry: string }
  return signedEntry
}

function Swap({ alice }: { alice: string }) {
  const { invoke, loading, error } = useSorobanWrite()

  const swap = () =>
    invoke({
      contractId: SWAP_CONTRACT,
      method: "swap",
      args: [
        new Address(alice).toScVal(),
        new Address(BOB).toScVal(),
        nativeToScVal(100, { type: "i128" }),
        nativeToScVal(50, { type: "i128" }),
      ],
      signAuthEntry: signForBob,
      authEntryExpiryLedgers: 30,
    })

  return (
    <div>
      <button onClick={swap} disabled={loading}>
        Swap
      </button>
      {error?.code === "SIGNING_FAILED" && <p>{error.message}</p>}
    </div>
  )
}
```

On the server, Bob's signature is one call to the SDK's `authorizeEntry`:

```ts
import { authorizeEntry, Keypair, xdr } from "@stellar/stellar-sdk"

export async function signAuthEntryForBob(
  entryXdr: string,
  validUntilLedgerSeq: number,
  networkPassphrase: string,
  bobTestnetSecret: string
): Promise<string> {
  // Load the testnet secret from your server's environment. Never ship it to the browser.
  const bob = Keypair.fromSecret(bobTestnetSecret)
  const entry = xdr.SorobanAuthorizationEntry.fromXDR(entryXdr, "base64")
  const signed = await authorizeEntry(entry, bob, validUntilLedgerSeq, networkPassphrase)
  return signed.toXDR("base64")
}
```

If Bob's server is down or refuses, `signForBob` can return `null`. With no wallet able to sign for Bob, `invoke()` then throws `SIGNING_FAILED` naming Bob's address.
