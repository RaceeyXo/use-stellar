# `useSep10Auth`

SEP-10 web authentication with strict challenge validation. This hook securely authenticates a connected Stellar wallet against an anchor to retrieve a JWT, which is required for SEP-6, SEP-24, and SEP-31 operations.

It enforces a strict validation lifecycle:
1. **Fetch**: Requests a challenge transaction from the anchor's `WEB_AUTH_ENDPOINT`.
2. **Validate**: Parses the challenge using `WebAuth.readChallengeTx` to guarantee it has sequence `0`, correct time bounds, and is signed by the anchor's verified `SIGNING_KEY` (fetched independently via `stellar.toml`).
3. **Verify**: Ensures the challenge's client account matches the currently connected wallet.
4. **Sign**: Only after all checks pass, prompts the wallet to sign the challenge.
5. **Client Domain Sign** (optional): If `clientDomain` is provided, calls the `signClientDomain` callback to sign the client domain operation on the server.
6. **Submit**: Exchanges the signed challenge for a JWT.

By default, the token is held in-memory and cleared immediately if the wallet disconnects or switches networks.

## Usage

### Basic Usage (without Client Domain)

```tsx
import { useSep10Auth } from "use-stellar"

function AnchorAuth() {
  const { authenticate, logout, token, authenticated, loading, error } = useSep10Auth({
    homeDomain: "testanchor.stellar.org",
  })

  const handleAuth = async () => {
    try {
      await authenticate()
      console.log("Successfully authenticated!")
    } catch (err) {
      if (err.name === "SEP10_VALIDATION_FAILED") {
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

When using `clientDomain`, you must provide a `signClientDomain` callback. This callback sends the challenge to your backend server, which signs it with your client domain's private key (the `SIGNING_KEY` from your domain's `stellar.toml`). Never expose the client domain private key in the browser.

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

Your backend route should:
1. Receive the challenge XDR and network passphrase
2. Load the client domain's private key (from a secure vault, never hardcoded)
3. Sign the transaction with the client domain account
4. Return the signed XDR

```typescript
// Example using Express and Stellar SDK
import { Transaction, StrKey } from "@stellar/stellar-sdk"
import express from "express"

const app = express()

// Load from environment (never hardcode!)
const CLIENT_DOMAIN_SECRET = process.env.CLIENT_DOMAIN_SECRET_KEY

app.post("/api/sign-client-domain", express.json(), async (req, res) => {
  const { transaction: xdr, networkPassphrase } = req.body

  if (!xdr || !networkPassphrase) {
    return res.status(400).json({ error: "Missing transaction or networkPassphrase" })
  }

  try {
    // Parse the challenge
    const tx = new Transaction(xdr, networkPassphrase)

    // Sign with the client domain account
    const clientDomainKeypair = StrKey.isValidEd25519SecretSeed(CLIENT_DOMAIN_SECRET)
      ? StrKey.decodeEd25519SecretSeed(CLIENT_DOMAIN_SECRET)
      : null

    if (!clientDomainKeypair) {
      throw new Error("Invalid client domain secret key")
    }

    tx.sign({ publicKey: clientDomainKeypair.publicKey(), secretKey: clientDomainKeypair.secretKey() })

    // Return the signed XDR
    res.json({ transaction: tx.toEnvelope().toXDR("base64") })
  } catch (err) {
    console.error("Failed to sign client domain:", err)
    res.status(500).json({ error: "Failed to sign transaction" })
  }
})
```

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
