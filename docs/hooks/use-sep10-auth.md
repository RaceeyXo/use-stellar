# useSep10Auth

Signs the connected wallet in to an anchor with SEP-10 and returns the anchor's session token (a JWT).

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSep10Auth } from "use-stellar"
```

## Basic usage

```tsx
import { useSep10Auth } from "use-stellar"

function AnchorSignIn() {
  const { authenticate, logout, authenticated, loading, error } = useSep10Auth({
    homeDomain: "testanchor.stellar.org",
  })

  if (authenticated) return <button onClick={logout}>Sign out</button>

  return (
    <div>
      <button onClick={() => authenticate().catch(() => undefined)} disabled={loading}>
        {loading ? "Signing in..." : "Sign in to the anchor"}
      </button>
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## What SEP-10 does

An anchor is a service that moves money between Stellar and the outside world, such as a bank deposit. Before an anchor deposits or withdraws for an account, it needs proof that the user controls that account. SEP-10 is that proof.

The anchor sends a challenge: a transaction that can never be submitted. The wallet signs it. The anchor checks the signature and returns a token. Your app sends that token with later SEP-6, SEP-12, SEP-24 and SEP-31 requests.

`authenticate()` runs these steps:

1. **Fetch.** Reads the anchor's `stellar.toml` for its `WEB_AUTH_ENDPOINT` and `SIGNING_KEY`, then requests a challenge.
2. **Validate.** Parses the challenge with `WebAuth.readChallengeTx`. It must have sequence `0`, valid time bounds, the right home domain and web auth domain, and a signature from the anchor's `SIGNING_KEY`.
3. **Verify.** Checks that the challenge is for the account being signed in.
4. **Sign.** Only after every check passes, opens the wallet to sign.
5. **Client domain signature** (optional). With `clientDomain`, passes the signed challenge to `signClientDomain` and checks what comes back.
6. **Submit.** Sends the signed challenge to the anchor and returns the token.

A challenge that fails any check is never signed. The hook fails with `SEP10_VALIDATION_FAILED` instead.

## Where the token is stored

By default the token lives only in memory, in the hook's React state. It is gone when the page reloads or the component unmounts. Nothing is written to `localStorage`.

The token is tied to the home domain, the account and the network it was issued for. Disconnecting the wallet, switching accounts or switching networks hides it at once.

### Security

The token lets anyone who holds it act as the user at the anchor until it expires: start deposits and withdrawals, and read KYC data. Treat it like a password.

- **In memory (the default).** Only code running in your page can read it. It does not survive a reload, so the user signs in again.
- **`persist: true` with `"local"` or `"session"`.** The token is saved in `localStorage` or `sessionStorage`. Any script on your origin can read it, including one injected through an XSS bug or a compromised dependency. Turn it on only if your app has a strict Content Security Policy, and prefer `"session"`, which is cleared when the tab closes.
- **A custom `SessionStorageAdapter`.** You decide where it goes, such as encrypted storage on React Native.

Do not send the token to servers other than the anchor that issued it. Call `logout()` when the user signs out of your app.

### Persisting the token

With `persist: true` the token is saved under a key made of the home domain, the account and the network. The `storage` option picks where:

| `storage`                 | Where the token goes                                                     |
| ------------------------- | ------------------------------------------------------------------------ |
| `"local"` (default)       | `localStorage`                                                           |
| `"session"`               | `sessionStorage`, cleared when the tab closes                            |
| a `SessionStorageAdapter` | your own backend, sync or async, for example React Native's AsyncStorage |

While an asynchronous adapter is read, `loading` is `true`. Nothing touches `localStorage` when another storage is passed.

- **Reload:** after a page load the wallet address starts as `null`, then the wallet reconnects. When the same account reconnects, its saved token is loaded and the user stays signed in.
- **Account switch:** switching from account A to B loads B's saved token, if any. A's token is never reported for B, not even for one render. A's token stays saved under A's key, so switching back to A restores it.
- **Expiry:** an expired saved token is removed when it is read. A timer also turns `authenticated` to `false` at the token's expiry time, without waiting for another render, and removes the saved token. Expiries longer than the `setTimeout` limit (about 24.8 days) are handled, and the timer is cleared on unmount.
- **`logout()`** removes the current account's saved token and leaves other accounts' tokens alone.
- **Storage failures:** if saving fails, the sign-in still succeeds; only persistence is lost. Unreadable storage counts as no saved token.

The Vue composable takes the same `persist` and `storage` options and behaves the same way.

## Parameters

| Parameter          | Type                                                          | Required            | Default                  | Description                                                                                         |
| ------------------ | ------------------------------------------------------------- | ------------------- | ------------------------ | --------------------------------------------------------------------------------------------------- |
| `homeDomain`       | `string`                                                      | Yes                 | —                        | The anchor's home domain, such as `"testanchor.stellar.org"`. Its `stellar.toml` is read from it.   |
| `account`          | `string`                                                      | No                  | Connected wallet address | The account to sign in. The wallet must be able to sign for it.                                     |
| `memo`             | `string`                                                      | No                  | —                        | A memo that identifies a sub-account of a shared account, per SEP-10.                               |
| `clientDomain`     | `string`                                                      | No                  | —                        | Your app's domain, so the anchor knows which app the user signed in from. Needs `signClientDomain`. |
| `signClientDomain` | `(xdr: string, networkPassphrase: string) => Promise<string>` | With `clientDomain` | —                        | Adds your client domain's signature. Call your own server from it.                                  |
| `persist`          | `boolean`                                                     | No                  | `false`                  | Save the token so it survives a reload. See [Security](#security).                                  |
| `storage`          | `"local" \| "session" \| SessionStorageAdapter`               | No                  | `"local"`                | Where to save the token when `persist` is `true`.                                                   |

## Return values

| Property        | Type                    | Description                                                                                                   |
| --------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `token`         | `string \| null`        | The JWT, or `null` when signed out or expired.                                                                |
| `expiresAt`     | `Date \| null`          | The token's `exp` claim, so you can sign in again before it runs out.                                         |
| `authenticated` | `boolean`               | `true` while there is a token that has not expired.                                                           |
| `loading`       | `boolean`               | `true` while the anchor's `stellar.toml` loads, while a saved token is read, and while `authenticate()` runs. |
| `error`         | `StellarError \| null`  | The last failure from `authenticate()`, cleared on the next call and by `logout()`.                           |
| `authenticate`  | `() => Promise<string>` | Runs the sign-in. Resolves with the token; rejects with a `StellarError`.                                     |
| `logout`        | `() => void`            | Forgets the token and removes the current account's saved copy.                                               |

## Examples

### Example 1 — sign in, then call the anchor

Send the token as a bearer token to the anchor's other services.

```tsx
import { useState } from "react"
import { useAnchor, useSep10Auth } from "use-stellar"

function DepositInfo() {
  const homeDomain = "testanchor.stellar.org"
  const { anchor } = useAnchor({ homeDomain })
  const { authenticate, token, loading } = useSep10Auth({ homeDomain })
  const [info, setInfo] = useState<unknown>(null)

  async function loadInfo() {
    const jwt = token ?? (await authenticate())
    if (!anchor?.transferServerSep24) return
    const response = await fetch(`${anchor.transferServerSep24}/info`, {
      headers: { Authorization: `Bearer ${jwt}` },
    })
    setInfo(await response.json())
  }

  return (
    <div>
      <button onClick={loadInfo} disabled={loading}>
        Load deposit options
      </button>
      {info !== null && <pre>{JSON.stringify(info, null, 2)}</pre>}
    </div>
  )
}
```

### Example 2 — stay signed in across reloads

```tsx
import { useSep10Auth } from "use-stellar"

function RememberedSignIn() {
  const { authenticated, expiresAt, authenticate, logout } = useSep10Auth({
    homeDomain: "testanchor.stellar.org",
    persist: true,
    storage: "session",
  })

  if (!authenticated) return <button onClick={() => authenticate()}>Sign in</button>

  return (
    <p>
      Signed in until {expiresAt?.toLocaleTimeString() ?? "the anchor ends the session"}.{" "}
      <button onClick={logout}>Sign out</button>
    </p>
  )
}
```

On React Native, pass AsyncStorage as the storage:

```tsx
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useSep10Auth } from "use-stellar"

export function useAnchorSession() {
  return useSep10Auth({
    homeDomain: "testanchor.stellar.org",
    persist: true,
    storage: AsyncStorage,
  })
}
```

### Example 3 — with a client domain

When using `clientDomain`, you must provide a `signClientDomain` callback, or sign-in fails with `VALIDATION_ERROR` before any request. This callback sends the challenge to your backend server, which signs it with your client domain's private key (the `SIGNING_KEY` from your domain's `stellar.toml`). Never expose the client domain private key in the browser.

```tsx
import { useSep10Auth } from "use-stellar"

function WalletWithClientDomain() {
  const { authenticate, authenticated, loading, error } = useSep10Auth({
    homeDomain: "testanchor.stellar.org",
    clientDomain: "myapp.stellar.org", // Your app's domain
    signClientDomain: async (xdr, networkPassphrase) => {
      // Send the challenge to your backend for client domain signing
      const response = await fetch("/api/sign-client-domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transaction: xdr, networkPassphrase }),
      })
      if (!response.ok) throw new Error("Failed to sign client domain")
      const { transaction } = await response.json()
      return transaction
    },
  })

  return (
    <button onClick={() => authenticate()} disabled={loading}>
      {loading ? "Authenticating..." : "Authenticate with Client Attribution"}
    </button>
  )
}
```

### The server route that signs for your client domain

The route holds the client domain's secret key, so it must sign **only SEP-10 challenges**. A route that signs whatever it is sent lets anyone get your key's signature on any transaction. Before signing, check that:

1. The transaction is for the network you expect (use your own setting, not one sent by the caller).
2. Its sequence number is `0`, so it can never be submitted to the network.
3. Every operation is a `manageData` operation, as in every SEP-10 challenge.
4. It has a `client_domain` operation whose source is your client domain key.

```typescript
// Express, testnet. Keep the secret in a vault or an environment variable.
import express from "express"
import { Keypair, Networks, Transaction } from "@stellar/stellar-sdk"

const NETWORK_PASSPHRASE = Networks.TESTNET
const clientDomainKey = Keypair.fromSecret(process.env.CLIENT_DOMAIN_SECRET_KEY!)

const app = express()

app.post("/api/sign-client-domain", express.json(), (req, res) => {
  let tx: Transaction
  try {
    tx = new Transaction(req.body.transaction, NETWORK_PASSPHRASE)
  } catch {
    return res.status(400).json({ error: "Not a transaction" })
  }

  const isChallenge =
    tx.sequence === "0" &&
    tx.operations.every(op => op.type === "manageData") &&
    tx.operations.some(
      op =>
        op.type === "manageData" &&
        op.name === "client_domain" &&
        op.source === clientDomainKey.publicKey()
    )
  if (!isChallenge) {
    return res.status(400).json({ error: "Not a SEP-10 challenge for this client domain" })
  }

  tx.sign(clientDomainKey)
  res.json({ transaction: tx.toXdr() })
})
```

The hook then checks the response too: it must be the same challenge, keep the wallet's signature, and carry a valid signature from the key named in the `client_domain` operation. Otherwise sign-in fails with `SEP10_VALIDATION_FAILED` and nothing is sent to the anchor.

### Example 4 — handling errors

```tsx
import { StellarError, useSep10Auth } from "use-stellar"

function SignInWithErrors() {
  const { authenticate, error, loading } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })

  async function handleSignIn() {
    try {
      await authenticate()
    } catch (err) {
      if (err instanceof StellarError && err.code === "SEP10_VALIDATION_FAILED") {
        // Never retry in a loop: a challenge that fails validation may be forged.
        console.error("The anchor's challenge did not pass validation.", err.message)
      }
    }
  }

  return (
    <div>
      <button onClick={handleSignIn} disabled={loading}>
        Sign in
      </button>
      {error?.code === "WALLET_REQUEST_REJECTED" && <p>You declined the request in your wallet.</p>}
      {error && error.code !== "WALLET_REQUEST_REJECTED" && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts
interface UseSep10AuthOptions {
  homeDomain: string
  account?: string
  memo?: string
  clientDomain?: string
  signClientDomain?: (xdr: string, networkPassphrase: string) => Promise<string>
  persist?: boolean
  storage?: "local" | "session" | SessionStorageAdapter
}

interface UseSep10AuthReturn {
  token: string | null
  expiresAt: Date | null
  authenticated: boolean
  loading: boolean
  error: StellarError | null
  authenticate: () => Promise<string>
  logout: () => void
}
```

## Common errors

| Error code                | Cause                                                                                                                                     | Fix                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                                                                                                   | Call `connect()` from `useWallet` first.                                  |
| `WRONG_NETWORK`           | The wallet is on a different network than `StellarProvider`.                                                                              | Switch the wallet to testnet.                                             |
| `VALIDATION_ERROR`        | `clientDomain` is set without `signClientDomain`.                                                                                         | Pass `signClientDomain`, or remove `clientDomain`.                        |
| `VALIDATION_ERROR`        | The anchor's `stellar.toml` has no `WEB_AUTH_ENDPOINT` or no `SIGNING_KEY`, or the signing key is not a valid public key.                 | The anchor does not support SEP-10. Check `homeDomain`.                   |
| `VALIDATION_ERROR`        | An `http://` home domain on mainnet.                                                                                                      | Use HTTPS.                                                                |
| `SEP10_VALIDATION_FAILED` | The challenge is missing, malformed, not signed by the anchor's key, for another account or domain, or expired while the wallet was open. | Do not retry automatically. Check the home domain, then sign in again.    |
| `SEP10_VALIDATION_FAILED` | The anchor refused the challenge or the signed challenge, or `signClientDomain` failed or returned a bad signature.                       | Read `error.message`. For client domains, check your server route.        |
| `WALLET_REQUEST_REJECTED` | The user declined to sign the challenge.                                                                                                  | Nothing was sent. Let the user try again.                                 |
| `SIGNING_FAILED`          | The wallet could not sign.                                                                                                                | Reconnect the wallet and try again.                                       |
| `NETWORK_ERROR`           | The anchor could not be reached, or `stellar.toml` took more than 10 seconds.                                                             | Check the connection and the home domain.                                 |
| `ACCOUNT_NOT_FOUND`       | The anchor's `stellar.toml` returned 404.                                                                                                 | Check the home domain.                                                    |
| `UNKNOWN`                 | `authenticate()` ran before `stellar.toml` loaded, or the anchor answered without a token.                                                | Wait until `loading` is `false`. For a missing token, contact the anchor. |

## Notes

- The hook reads `stellar.toml` with [`useAnchor`](./use-anchor.md) as soon as it mounts, so `loading` is `true` at first. Disable the sign-in button until it is `false`.
- `authenticate()` always signs in again, even when a token exists. Check `authenticated` first if you want to reuse a token.
- The token expires when the anchor says, usually after a day. `authenticated` turns `false` at that moment on its own.

### Why the client domain key never goes in the browser

The browser is an inherently unsafe environment for handling private keys:

- **XSS attacks**: Malicious code can steal keys from memory
- **Man-in-the-middle**: Network interception can expose keys
- **Local storage**: Even encrypted storage can be compromised

Instead, the `signClientDomain` callback architecture lets your app delegate signing to a secure backend server where you control the environment and can protect secrets with:

- Hardware security modules (HSMs)
- Encrypted key storage
- Audit logging
- Access controls and monitoring

## Related hooks

- [`useAnchor`](./use-anchor.md) — reads the anchor's `stellar.toml`, including its SEP-24 and SEP-6 endpoints.
- [`useWallet`](./use-wallet.md) — connects the wallet that signs the challenge.
