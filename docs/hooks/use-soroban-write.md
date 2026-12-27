# useSorobanWrite

Calls a Soroban contract function that changes state, signed by the connected wallet, and waits for the result.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSorobanWrite } from "use-stellar"
```

## Basic usage

```tsx
import { useSorobanWrite } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

function Increment({ contractId }: { contractId: string }) {
  const { invoke, loading, error, result } = useSorobanWrite<number>()

  async function handleClick() {
    try {
      await invoke({ contractId, method: "increment", args: [xdr.ScVal.scvU32(1)] })
    } catch {
      // `error` holds the StellarError; it is shown below.
    }
  }

  return (
    <div>
      <button onClick={handleClick} disabled={loading}>
        {loading ? "Incrementing..." : "Increment"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>New count: {result.result}</p>}
    </div>
  )
}
```

## What happens when you call `invoke`

A contract call that changes state is a transaction. `invoke` runs five steps:

1. **Build.** Loads your account from Horizon and builds a transaction that calls `method` with `args`.
2. **Simulate.** Runs the transaction on the Soroban RPC without submitting it. The RPC reports which ledger entries the call reads and writes, and the resource fee.
3. **Assemble.** Adds that footprint and resource fee to the transaction.
4. **Sign.** Opens the wallet so the user can sign.
5. **Send and poll.** Submits the transaction, then asks the RPC for the result every two seconds until it is in a ledger or `timeout` passes.

The value the function returns is decoded with `scValToNative` and resolved as `result`.

Some calls also need the approval of an account other than the one paying, such as the other side of an atomic swap. See [Calls that need another account to sign](#calls-that-need-another-account-to-sign).

## Converting arguments

Soroban functions are strongly typed. A function that declares `u32` rejects a `u64`. `Symbol`, `String` and `Address` are three different types, even though all three look like a JavaScript string. So `args` takes `xdr.ScVal` values, and you say the type of each one.

Find the types in the contract's source or its spec. Then convert each argument:

| Contract type          | JavaScript value   | Conversion                                             |
| ---------------------- | ------------------ | ------------------------------------------------------ |
| `Address`              | `"G..."`, `"C..."` | `new Address(value).toScVal()`                         |
| `u32` / `i32`          | `number`           | `xdr.ScVal.scvU32(value)` / `xdr.ScVal.scvI32(value)`  |
| `u64` / `i64`          | `bigint`           | `nativeToScVal(value, { type: "u64" })` (or `"i64"`)   |
| `u128` / `i128`        | `bigint`           | `nativeToScVal(value, { type: "i128" })` (or `"u128"`) |
| `bool`                 | `boolean`          | `xdr.ScVal.scvBool(value)`                             |
| `Symbol`               | `string`           | `xdr.ScVal.scvSymbol(value)`                           |
| `String`               | `string`           | `xdr.ScVal.scvString(value)`                           |
| `Bytes` / `BytesN<32>` | `Uint8Array`       | `xdr.ScVal.scvBytes(value)`                            |
| `Vec<T>`               | array              | `xdr.ScVal.scvVec(items.map(convertItem))`             |

Token amounts are `i128` in the smallest unit. With 7 decimals, 10 tokens is `100_000_000n`:

```ts
import { Address, nativeToScVal } from "@stellar/stellar-sdk"

const from = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const to = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"

// transfer(from: Address, to: Address, amount: i128)
const args = [
  new Address(from).toScVal(),
  new Address(to).toScVal(),
  nativeToScVal(100_000_000n, { type: "i128" }),
]
```

If a value has the wrong type, simulation fails with `SIMULATION_FAILED`, and nothing is signed.

## Parameters

This hook takes one optional type parameter, `T`: the type of the decoded return value. `invoke` takes one options object:

| Option       | Type          | Required | Default | Description                                                                                                                      |
| ------------ | ------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `contractId` | `string`      | Yes      | —       | The contract's C-prefixed 56-character address.                                                                                  |
| `method`     | `string`      | Yes      | —       | The contract function to call.                                                                                                   |
| `args`       | `xdr.ScVal[]` | No       | `[]`    | The function's arguments, in order. See [Converting arguments](#converting-arguments).                                           |
| `fee`        | `string`      | No       | `"100"` | Inclusion fee in stroops. The resource fee from simulation is added on top.                                                      |
| `timeout`    | `number`      | No       | `30000` | How long, in milliseconds, to poll for the result before `TX_TIMEOUT`. Also sets the transaction's time bound, in whole seconds. |

## Return values

| Property  | Type                                                                      | Description                                                                              |
| --------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `invoke`  | `(options: SorobanInvokeOptions) => Promise<{ hash: string; result: T }>` | Runs the call. Resolves with the hash and decoded result; rejects with a `StellarError`. |
| `loading` | `boolean`                                                                 | `true` from the call until it settles.                                                   |
| `error`   | `StellarError \| null`                                                    | The last failure, cleared on the next call and by `reset()`.                             |
| `result`  | `{ hash: string; result: T } \| null`                                     | The last successful call. `result` is `undefined` for a function that returns nothing.   |
| `phase`   | `SubmissionPhase`                                                         | Which step is running. See [Submission phase](#submission-phase).                        |
| `reset`   | `() => void`                                                              | Clears `loading`, `error`, `result` and `phase`.                                         |

## Submission phase

`useSorobanWrite` reports which step a submission is on through `phase`, the same field `useSendPayment` returns:

| `phase`        | Meaning                                                                  |
| :------------- | :----------------------------------------------------------------------- |
| `"idle"`       | Nothing in flight. Also the value after success, failure, and `reset()`. |
| `"building"`   | Loading the account, simulating the call, and building the transaction.  |
| `"signing"`    | Waiting for the wallet. Show "Check your wallet" here.                   |
| `"submitting"` | Sending the signed transaction.                                          |
| `"confirming"` | Polling the RPC for the result of the sent transaction.                  |

```tsx
const { invoke, phase } = useSorobanWrite()
const label =
  phase === "signing" ? "Check your wallet…" : phase === "idle" ? "Call contract" : "Working…"
```

A rejected signature returns `phase` to `"idle"`. Only the latest call moves `phase`: a call abandoned by `reset()` or replaced by a newer call is ignored. The Vue composable exposes the same `phase` as a `Ref<SubmissionPhase>`.

## Calls that need another account to sign

A contract can require approval from several accounts. For example, a swap moves tokens out of two accounts, so both must agree. The connected wallet signs the transaction itself. Every other account signs an **authorization entry**: a signed approval of just that call.

After simulating, `invoke()` finds the entries that belong to an account other than the connected wallet. For each one it:

1. uses the matching `authSigners` entry, if you passed one for that address (see [Authorising from a contract account](#authorising-from-a-contract-account-ml-dsa-passkeys-hsms));
2. otherwise calls your `signAuthEntry` callback, if you passed one;
3. otherwise asks the connected wallet, when its adapter supports `signAuthEntry` (Freighter does) and holds that account's key;
4. otherwise records the account as missing.

If any account is missing, `invoke()` throws `SIGNING_FAILED` before anything is signed or sent. The message names every missing account, and `err.missingSigners` lists them.

Once every entry is signed, the call is simulated again, because checking the signatures changes the resource fee. Calls with no extra signer skip all of this and behave exactly as before.

| Option                   | Type              | Default | Description                                                                                                         |
| :----------------------- | :---------------- | :------ | :------------------------------------------------------------------------------------------------------------------ |
| `signAuthEntry`          | `AuthEntrySigner` | —       | Signs one entry. Resolve with the signed entry (or its base64 XDR), or `null` to let the wallet try.                |
| `authSigners`            | `AuthSigner[]`    | `[]`    | Per-address signers that return any signature scheme, for custom account contracts.                                 |
| `authEntryExpiryLedgers` | `number`          | `60`    | Ledgers each signature stays valid, about five seconds each. Keep it short so a signature cannot be replayed later. |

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
      entry: request.entry.toXdr("base64"),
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
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(entryXdr, "base64")
  const signed = await authorizeEntry(entry, bob, validUntilLedgerSeq, networkPassphrase)
  return signed.toXdr("base64")
}
```

If Bob's server is down or refuses, `signForBob` can return `null`. With no wallet able to sign for Bob, `invoke()` then throws `SIGNING_FAILED` naming Bob's address.

## Authorising from a contract account (ML-DSA, passkeys, HSMs)

A custom account contract decides in its `__check_auth` what counts as a
valid signature. Since Protocol 30 (CAP-87), Soroban can verify ML-DSA, the
NIST post-quantum signature scheme, so an account contract can be held by a
quantum-safe key. Its authorization entries need that signature, not an
Ed25519 one, so neither the wallet nor `authorizeEntry` with a `Keypair` can
produce it.

Pass `authSigners`: one entry per address, each with a `sign` function. For
every authorization entry the simulation says that address must approve,
`sign` gets the entry's 32-byte signing payload and returns the signature.
Return bytes, which are written as `scvBytes`, or a whole `xdr.ScVal` when
the contract expects a structure; it goes into the entry exactly as given.
The call is then simulated again with the signed entries, so the fee covers
the contract's verification, before the wallet signs the transaction.

```tsx
import { useSorobanWrite } from "use-stellar"

// Your ML-DSA-44 signer: a library, an HSM or a remote signing service.
// ML-DSA-44 signatures are 2,420 bytes.
declare function signWithMlDsa44(payload: Uint8Array): Promise<Uint8Array>

// A testnet account contract whose __check_auth verifies ML-DSA-44.
const VAULT = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"
const POOL = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

function WithdrawFromVault() {
  const { invoke, loading, error } = useSorobanWrite()

  const withdraw = () =>
    invoke({
      contractId: POOL,
      method: "withdraw",
      authSigners: [{ address: VAULT, sign: payload => signWithMlDsa44(payload) }],
    })

  return (
    <>
      <button onClick={withdraw} disabled={loading}>
        Withdraw
      </button>
      {error && <p>{error.message}</p>}
    </>
  )
}
```

Entries for the connected wallet's own account are still covered by its
transaction signature, and entries for other `G...` accounts still go to
`signAuthEntry` and then the wallet. If any entry is left without a
signature, `invoke` fails with `SIGNING_FAILED` before the wallet opens, and
`error.missingSigners` lists the addresses.

## What to do after `TX_TIMEOUT`

`TX_TIMEOUT` does not mean the call failed. The transaction was sent, and the hook stopped waiting for it. It may still land in a later ledger.

Do not call `invoke` again straight away. A second call is a new transaction. If the first one lands too, the contract function runs twice: a transfer is paid twice.

Instead, keep asking the RPC about the hash in `error.hash` until the transaction settles:

```ts
import { rpc } from "@stellar/stellar-sdk"

const server = new rpc.Server("https://soroban-testnet.stellar.org")

/** Polls one transaction until it settles, or until `attempts` run out. */
export async function waitForTransaction(hash: string, attempts = 15) {
  for (let i = 0; i < attempts; i += 1) {
    const response = await server.getTransaction(hash)
    if (response.status === rpc.Api.GetTransactionStatus.SUCCESS) return "success" as const
    if (response.status === rpc.Api.GetTransactionStatus.FAILED) return "failed" as const
    // NOT_FOUND: not in a ledger yet.
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  return "unknown" as const
}
```

- `"success"`: the call went through. Refresh what your UI shows.
- `"failed"`: the call ran and failed on the network. You can fix the cause and call `invoke` again.
- `"unknown"` after the time bound has passed: the transaction can no longer be included. The time bound is `timeout` in seconds from when it was built. It is safe to call `invoke` again.

## Examples

### Example 1 — transfer a token

```tsx
import { useSorobanWrite } from "use-stellar"
import { Address, nativeToScVal } from "@stellar/stellar-sdk"

function Transfer({ tokenId, from, to }: { tokenId: string; from: string; to: string }) {
  const { invoke, phase, result } = useSorobanWrite()

  function send() {
    return invoke({
      contractId: tokenId,
      method: "transfer",
      args: [
        new Address(from).toScVal(),
        new Address(to).toScVal(),
        nativeToScVal(10_000_000n, { type: "i128" }), // 1 token with 7 decimals
      ],
    })
  }

  return (
    <div>
      <button onClick={send} disabled={phase !== "idle"}>
        {phase === "signing" ? "Check your wallet…" : "Send 1 token"}
      </button>
      {result && <p>Sent in {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — a higher fee and a longer timeout

When the network is busy, raise the inclusion fee and wait longer before giving up.

```tsx
import { useSorobanWrite } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

function Vote({ contractId, proposal }: { contractId: string; proposal: number }) {
  const { invoke, loading } = useSorobanWrite<boolean>()

  return (
    <button
      disabled={loading}
      onClick={() =>
        invoke({
          contractId,
          method: "vote",
          args: [xdr.ScVal.scvU32(proposal)],
          fee: "10000",
          timeout: 60000,
        })
      }
    >
      Vote
    </button>
  )
}
```

### Example 3 — handling errors

```tsx
import { StellarError, useSorobanWrite } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

function Claim({ contractId }: { contractId: string }) {
  const { invoke, error, reset } = useSorobanWrite()

  async function claim() {
    try {
      await invoke({ contractId, method: "claim", args: [xdr.ScVal.scvSymbol("daily")] })
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "TX_TIMEOUT") {
        // Sent, but not confirmed. Poll err.hash before you call invoke again.
        console.warn(`Transaction ${err.hash} is still pending.`)
      }
    }
  }

  if (error?.code === "RESTORE_PREAMBLE_REQUIRED") {
    // See useSorobanRestore for a component that does the restore.
    return <p>Part of this contract's storage is archived. Restore it, then try again.</p>
  }

  return (
    <div>
      <button onClick={claim}>Claim</button>
      {error && (
        <p>
          {error.code}: {error.message} <button onClick={reset}>Dismiss</button>
        </p>
      )}
    </div>
  )
}
```

## TypeScript

```ts
import type { xdr } from "@stellar/stellar-sdk"
import type { StellarError, SubmissionPhase } from "use-stellar"

interface SorobanInvokeOptions {
  contractId: string
  method: string
  /** Explicit XDR arguments to prevent type mismatches on write paths */
  args?: xdr.ScVal[]
  /** Inclusion fee in stroops. The resource fee is derived from simulation automatically. */
  fee?: string
  /** Poll timeout in ms before giving up and surfacing TX_TIMEOUT (default 30000). */
  timeout?: number
}

interface UseSorobanWriteReturn<T = unknown> {
  invoke: (options: SorobanInvokeOptions) => Promise<{ hash: string; result: T }>
  loading: boolean
  error: StellarError | null
  result: { hash: string; result: T } | null
  phase: SubmissionPhase
  reset: () => void
}
```

`T` is not checked at runtime. It only tells TypeScript what to expect from `scValToNative`.

## Common errors

| Error code                  | Cause                                                                                                                                                                   | Fix                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`          | `invoke` ran during server rendering.                                                                                                                                   | Call it from an event handler in a `"use client"` component.                                                               |
| `VALIDATION_ERROR`          | `contractId` is not a C-prefixed 56-character address.                                                                                                                  | Pass the contract's address, not a `G...` account or a WASM hash.                                                          |
| `VALIDATION_ERROR`          | No Soroban RPC URL is configured, which is the default on mainnet.                                                                                                      | Set `networkConfig.sorobanUrl` on `StellarProvider`.                                                                       |
| `WALLET_NOT_CONNECTED`      | No wallet is connected.                                                                                                                                                 | Call `connect()` from `useWallet` first.                                                                                   |
| `WRONG_NETWORK`             | The wallet is on a different network than `StellarProvider`.                                                                                                            | Switch the wallet to testnet.                                                                                              |
| `NETWORK_ERROR`             | The device is offline, or Horizon or the RPC could not be reached.                                                                                                      | Check the connection and try again.                                                                                        |
| `ACCOUNT_NOT_FOUND`         | The connected account is not funded on this network.                                                                                                                    | Fund it on testnet with Friendbot.                                                                                         |
| `SIMULATION_FAILED`         | The call fails when simulated: a wrong method name, wrong argument types, or the contract panicked.                                                                     | Read `error.message`, which carries the RPC's reason. Check the arguments against the contract.                            |
| `RESTORE_PREAMBLE_REQUIRED` | Storage the call needs is archived.                                                                                                                                     | Pass the error to [`useSorobanRestore`](./use-soroban-restore.md), then call `invoke` again.                               |
| `WALLET_UNSUPPORTED`        | The connected wallet has no registered adapter.                                                                                                                         | Reconnect with a supported wallet.                                                                                         |
| `WALLET_REQUEST_REJECTED`   | The user declined the signature.                                                                                                                                        | Nothing was sent. Let the user try again.                                                                                  |
| `SIGNING_FAILED`            | The wallet could not sign.                                                                                                                                              | Reconnect the wallet and try again.                                                                                        |
| `SIGNING_FAILED`            | Another account must authorize the call, and neither `signAuthEntry` nor the wallet could sign for it. The message names each account; `err.missingSigners` lists them. | Collect that account's signature. See [Calls that need another account to sign](#calls-that-need-another-account-to-sign). |
| `TRANSACTION_FAILED`        | The RPC rejected the transaction, or it failed in the ledger. `error.hash` is set when there is one.                                                                    | Read `error.message` for the result code, fix the cause, and call `invoke` again.                                          |
| `TX_TIMEOUT`                | Polling stopped after `timeout`. The transaction may still land.                                                                                                        | See [What to do after `TX_TIMEOUT`](#what-to-do-after-tx_timeout).                                                         |
| `RATE_LIMITED`              | Horizon or the RPC rate-limited the request.                                                                                                                            | Wait and try again.                                                                                                        |

## Notes

- To read contract state without a transaction, use [`useSorobanContract`](./use-soroban-contract.md) or [`useContractData`](./use-contract-data.md).
- After a successful call, cached account data for the signer is refreshed, because the call paid fees and may have moved balances. Contract reads are not refreshed: call their `refetch()`.
- The return value is decoded with `scValToNative`. If decoding fails, `result` holds the raw `xdr.ScVal`.

## Related hooks

- [`useSorobanRestore`](./use-soroban-restore.md) — restores archived data a call needs.
- [`useSorobanContract`](./use-soroban-contract.md) — reads contract state by simulating a call.
- [`useContractData`](./use-contract-data.md) — reads one contract storage entry directly.
- [`useContractEvents`](./use-contract-events.md) — follows the events a contract emits.
- [`useWallet`](./use-wallet.md) — connects the wallet that signs the call.
