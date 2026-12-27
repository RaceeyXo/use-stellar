# useSignMessage

Signs a plain message with the connected wallet, so you can prove who controls a Stellar account without a transaction or a fee.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSignMessage, verifyMessage } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`, with a wallet already connected via `useWallet`.

```tsx
import { useSignMessage } from "use-stellar"

function SignIn({ nonce }: { nonce: string }) {
  const { signMessage, loading, error, result } = useSignMessage()

  const handleClick = async () => {
    await signMessage(`example.com wants you to sign in.\nNonce: ${nonce}`)
  }

  return (
    <div>
      <button onClick={handleClick} disabled={loading}>
        {loading ? "Waiting for the wallet…" : "Sign in"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Signed by {result.address}</p>}
    </div>
  )
}
```

## Parameters

`useSignMessage` takes no parameters. Call the `signMessage` function it returns with the message to sign.

| Parameter | Type     | Required | Default | Description                                                       |
| --------- | -------- | -------- | ------- | ----------------------------------------------------------------- |
| `message` | `string` | Yes      | —       | The text to sign. The wallet shows it to the user before signing. |

## Return values

| Property      | Type                                                  | Description                                                                                          |
| ------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `signMessage` | `(message: string) => Promise<SignedMessage \| null>` | Asks the wallet to sign. Resolves the signed message, or `null` on failure, which also sets `error`. |
| `loading`     | `boolean`                                             | `true` while the wallet is open.                                                                     |
| `error`       | `StellarError \| null`                                | The error from the latest call, or `null`.                                                           |
| `result`      | `SignedMessage \| null`                               | The latest signed message: `{ message, address, signature }`.                                        |
| `reset`       | `() => void`                                          | Clears `error` and `result`.                                                                         |

`signature` is always base64, whatever encoding the wallet returns.

## Wallet support

Message signing is an optional part of a wallet adapter. A wallet without it gives `WALLET_UNSUPPORTED`.

| Wallet        | Supported | Notes                                                                                             |
| ------------- | --------- | ------------------------------------------------------------------------------------------------- |
| Freighter     | Yes       | Signs in the SEP-53 format. Older versions return raw bytes, which the adapter turns into base64. |
| Albedo        | No        | Albedo's message signing does not use the SEP-53 format.                                          |
| xBull         | No        | `WALLET_UNSUPPORTED`.                                                                             |
| Rabet         | No        | `WALLET_UNSUPPORTED`.                                                                             |
| LOBSTR        | No        | `WALLET_UNSUPPORTED`.                                                                             |
| HOT Wallet    | No        | `WALLET_UNSUPPORTED`.                                                                             |
| Trezor        | No        | `WALLET_UNSUPPORTED`.                                                                             |
| WalletConnect | No        | `WALLET_UNSUPPORTED`.                                                                             |

A custom adapter adds support by implementing `signMessage(message, options)`, which resolves the base64 signature. The adapter conformance kit (`describeWalletAdapter` in `packages/core/src/wallets/testing`) tests it once you pass its `messageSigning` fakes.

## Examples

### Example 1 — sign in with a nonce from your server

Ask your server for a nonce, put it and your domain in the message, and send the result back.

```tsx
import { useSignMessage } from "use-stellar"

function SignInWithStellar() {
  const { signMessage, loading } = useSignMessage()

  const handleClick = async () => {
    const { nonce } = await fetch("/api/nonce").then(res => res.json())
    const signed = await signMessage(`example.com wants you to sign in.\nNonce: ${nonce}`)
    if (!signed) return
    await fetch("/api/sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signed),
    })
  }

  return (
    <button onClick={handleClick} disabled={loading}>
      Sign in with Stellar
    </button>
  )
}
```

### Example 2 — verify on your server

`verifyMessage` needs no wallet and no network, so it runs in Node. It returns `false`, and never throws, when the message, the address or the signature does not match.

```ts
import { verifyMessage } from "use-stellar/core"

export function checkSignIn(
  body: { message: string; address: string; signature: string },
  expectedNonce: string
): boolean {
  if (!body.message.startsWith("example.com wants you to sign in.")) return false
  if (!body.message.endsWith(`Nonce: ${expectedNonce}`)) return false
  return verifyMessage(body)
}
```

### Example 3 — handling errors

```tsx
import { useSignMessage } from "use-stellar"

function SignWithFallback() {
  const { signMessage, error, reset } = useSignMessage()

  if (error?.code === "WALLET_UNSUPPORTED") {
    return <p>Your wallet cannot sign messages. Connect Freighter to sign in.</p>
  }

  if (error) {
    return (
      <div>
        <p>Something went wrong: {error.message}</p>
        <button onClick={reset}>Try again</button>
      </div>
    )
  }

  return (
    <button onClick={() => signMessage("example.com: confirm you own this account")}>Sign</button>
  )
}
```

## TypeScript

```ts
interface SignedMessage {
  message: string
  address: string
  signature: string
}

interface UseSignMessageReturn {
  signMessage: (message: string) => Promise<SignedMessage | null>
  loading: boolean
  error: StellarError | null
  result: SignedMessage | null
  reset: () => void
}

declare function verifyMessage(signed: SignedMessage): boolean
```

## Common errors

| Error code                | Cause                                                             | Fix                                                              |
| ------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| `WALLET_NOT_CONNECTED`    | `signMessage()` ran before a wallet was connected.                | Call `connect()` from `useWallet` first.                         |
| `WALLET_UNSUPPORTED`      | The connected wallet cannot sign messages.                        | See the wallet support table. Offer Freighter instead.           |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                                  | Treat it as a cancellation. Do not retry on your own.            |
| `SIGNING_FAILED`          | The wallet returned no signature, or signed with another account. | Ask the user to check the wallet's active account and try again. |

## Notes

- **Prevent replay.** A valid signature proves who signed, not when or for whom. Put a nonce your server issued and your domain in every message. On the server, check both, accept each nonce once, and let it expire.
- The message is signed in the [SEP-53](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md) format: the wallet signs the SHA-256 of `"Stellar Signed Message:\n"` followed by the message. `verifyMessage` checks exactly that.
- Signing a message does not touch the network and costs nothing. The account does not need to be funded.
- `verifyMessage` is exported from both `use-stellar` and the React-free `use-stellar/core`.

## Related hooks

- [`useWallet`](./use-wallet.md) — connect a wallet before calling `signMessage()`.
- [`useSep10Auth`](./use-sep10-auth.md) — sign in to an anchor with a SEP-10 challenge transaction instead.
