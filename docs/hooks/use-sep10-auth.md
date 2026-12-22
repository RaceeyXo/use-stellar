# `useSep10Auth`

SEP-10 web authentication with strict challenge validation. This hook securely authenticates a connected Stellar wallet against an anchor to retrieve a JWT, which is required for SEP-6, SEP-24, and SEP-31 operations.

It enforces a strict validation lifecycle:

1. **Fetch**: Requests a challenge transaction from the anchor's `WEB_AUTH_ENDPOINT`.
2. **Validate**: Parses the challenge using `WebAuth.readChallengeTx` to guarantee it has sequence `0`, correct time bounds, and is signed by the anchor's verified `SIGNING_KEY` (fetched independently via `stellar.toml`).
3. **Verify**: Ensures the challenge's client account matches the currently connected wallet.
4. **Sign**: Only after all checks pass, prompts the wallet to sign the challenge.
5. **Client domain signature** (optional): if `clientDomain` is set, passes the wallet-signed challenge to `signClientDomain` and checks what it returns.
6. **Submit**: Exchanges the signed challenge for a JWT.

By default, the token is held in memory and cleared immediately if the wallet disconnects or switches networks.

### Persisting the token

With `persist: true` the token is saved under a key made of the home domain, the account and the network. The `storage` option picks where:

| `storage` | Where the token goes |
| --- | --- |
| `"local"` (default) | `localStorage` |
| `"session"` | `sessionStorage`, cleared when the tab closes |
| a `SessionStorageAdapter` | your own backend, sync or async, for example React Native's AsyncStorage |

```tsx
import AsyncStorage from "@react-native-async-storage/async-storage"

const auth = useSep10Auth({
  homeDomain: "testanchor.stellar.org",
  persist: true,
  storage: AsyncStorage,
})
```

While an asynchronous adapter is read, `loading` is `true`. Nothing touches `localStorage` when another storage is passed.

- **Reload:** after a page load the wallet address starts as `null`, then the wallet reconnects. When the same account reconnects, its saved token is loaded and the user stays signed in.
- **Account switch:** switching from account A to B loads B's saved token, if any. A's token is never reported for B, not even for one render. A's token stays saved under A's key, so switching back to A restores it.
- **Expiry:** an expired saved token is removed when it is read. A timer also turns `authenticated` to `false` at the token's expiry time, without waiting for another render, and removes the saved token. Expiries longer than the `setTimeout` limit (about 24.8 days) are handled, and the timer is cleared on unmount.
- **`logout()`** removes the current account's saved token and leaves other accounts' tokens alone.

The Vue composable takes the same `persist` and `storage` options and behaves the same way. Its token is tied to the account, network and home domain it was issued for, so any change to those hides it at once.

## Usage

### Basic Usage (without Client Domain)

```tsx
import { StellarError, useSep10Auth } from "use-stellar"

function AnchorAuth() {
  const { authenticate, logout, token, authenticated, loading, error } = useSep10Auth({
    homeDomain: "testanchor.stellar.org",
  })

  const handleAuth = async () => {
    try {
      await authenticate()
      console.log("Successfully authenticated!")
    } catch (err) {
      if (err instanceof StellarError && err.code === "SEP10_VALIDATION_FAILED") {
        console.error("The anchor returned an invalid or tampered challenge.")
      }
    }
  }

  return (
    <div>
      {authenticated ? (
        <button onClick={logout}>Log Out</button>
      ) : (
        <button onClick={handleAuth} disabled={loading}>
          {loading ? "Authenticating..." : "Authenticate"}
        </button>
      )}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

### With Client Domain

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

### Server Route Example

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
  res.json({ transaction: tx.toXDR() })
})
```

The hook then checks the response too: it must be the same challenge, keep the wallet's signature, and carry a valid signature from the key named in the `client_domain` operation. Otherwise sign-in fails with `SEP10_VALIDATION_FAILED` and nothing is sent to the anchor.

## Why not accept secret keys in the browser?

The browser is an inherently unsafe environment for handling private keys:

- **XSS attacks**: Malicious code can steal keys from memory
- **Man-in-the-middle**: Network interception can expose keys
- **Local storage**: Even encrypted storage can be compromised

Instead, the `signClientDomain` callback architecture lets your app delegate signing to a secure backend server where you control the environment and can protect secrets with:

- Hardware security modules (HSMs)
- Encrypted key storage
- Audit logging
- Access controls and monitoring
