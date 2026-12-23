# use-stellar

React hooks for the Stellar network. The simplest way to build dApps on Stellar.

```bash
pnpm install use-stellar
```

---

## The problem

Building a React app on Stellar means writing the same boilerplate every time — wallet connection, balance fetching, transaction submission, account loading. Every developer solves this from scratch.

`use-stellar` is the shared solution. One package. Clean hooks. Works with any React or Next.js app.

---

## Installation

Install `use-stellar`. `@stellar/stellar-sdk` is bundled as a regular dependency — you do not need to install it separately, but you can install it explicitly if your own code imports from it directly:

```bash
# npm
npm install use-stellar

# pnpm
pnpm add use-stellar

# yarn
yarn add use-stellar
```

React is an optional peer dependency so non-React adapters can use the React-free `use-stellar/core` entry without installing React. The main `use-stellar` entry exports React hooks and requires React 18 or later.

If you import `@stellar/stellar-sdk` directly in your own code, add it as well:

```bash
npm install use-stellar @stellar/stellar-sdk
```

> **Note:** `packages/core/package.json` declares `@stellar/stellar-sdk` under `dependencies`, not `peerDependencies`. It is shipped with the package. See [pkg-02](https://github.com/RaceeyXo/use-stellar/issues) for the ongoing discussion about the dependency layout.

---

## Getting started quickstart

Follow these steps to integrate `use-stellar` into your application.

### 1. Wrap your app in `StellarProvider`

At the root of your application (e.g., `main.tsx` in Vite/CRA, or `app/layout.tsx` in Next.js), wrap your component tree in `StellarProvider`. By default, the provider connects to **Testnet** (recommended for development).

```tsx
import React from "react"
import ReactDOM from "react-dom/client"
import { StellarProvider } from "use-stellar"
import App from "./App"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StellarProvider network="testnet">
      <App />
    </StellarProvider>
  </React.StrictMode>
)
```

### 2. Connect a wallet

Use the `useWallet` hook to prompt wallet connection and display connection status.

```tsx
import { useWallet } from "use-stellar"

export function WalletConnect() {
  const { connected, connecting, address, error, connect, disconnect } = useWallet()

  if (connecting) return <button disabled>Connecting...</button>

  if (connected) {
    return (
      <div>
        <p>
          Connected: <code>{address}</code>
        </p>
        <button onClick={disconnect}>Disconnect</button>
      </div>
    )
  }

  return (
    <div>
      <button onClick={() => connect("freighter")}>Connect Freighter</button>
      {error && <p style={{ color: "red" }}>{error.message}</p>}
    </div>
  )
}
```

### 3. Read XLM Balance

Use the `useBalance` hook to display the user's XLM balance. Pass `watch: true` to automatically poll and update the balance every 10 seconds.

```tsx
import { useBalance } from "use-stellar"

export function AccountBalance() {
  const { balance, loading, error } = useBalance({
    watch: true, // Auto-refreshes every 10s
  })

  if (loading) return <p>Loading balance...</p>
  if (error) return <p style={{ color: "red" }}>Error: {error.message}</p>

  return (
    <p>
      XLM Balance: <strong>{balance ?? "0"}</strong> XLM
    </p>
  )
}
```

### 4. Send a testnet payment

Use the `useSendPayment` hook to submit payments. Ensure the user's wallet is connected before triggering this action.

> [!WARNING]
> **Safety Note:** Always test your application on the Stellar Testnet. Never use real XLM or real assets during development. The examples below target the SDF Testnet.

```tsx
import { useSendPayment } from "use-stellar"

export function SendPayment() {
  const { send, loading, error, result } = useSendPayment()

  const handlePayment = async () => {
    try {
      const outcome = await send({
        to: "GDLUW7G2E66W4J... [Replace with a valid testnet destination address]",
        asset: "XLM",
        amount: "1.5",
        memo: "Quickstart test payment",
      })
      console.log("Transaction submitted:", outcome.hash)
    } catch (err) {
      console.error(err)
    }
  }

  return (
    <div>
      <button onClick={handlePayment} disabled={loading}>
        {loading ? "Sending..." : "Send 1.5 XLM"}
      </button>
      {result?.status === "success" && (
        <p style={{ color: "green" }}>
          Success! Hash: <code>{result.hash}</code>
        </p>
      )}
      {error && <p style={{ color: "red" }}>Payment failed: {error.message}</p>}
    </div>
  )
}
```

---

## Wallet setup & funding

To test your application locally, you will need the Freighter browser wallet set up on the Stellar Testnet.

1. **Install Freighter**: Go to [freighter.app](https://www.freighter.app) and install the extension for Chrome, Firefox, Edge, or Brave.
2. **Switch Freighter to Testnet**:
   - Open Freighter, click the gear icon (Settings) in the top-right corner.
   - Select **Preferences** -> **Active Network**.
   - Select **Test Network**.
3. **Fund Your Account**:
   - Copy your Stellar public address from Freighter (starts with `G`).
   - Navigate to the [Stellar Laboratory Friendbot](https://laboratory.stellar.org/#friendbot).
   - Paste your address and click **Get test network lumens**. This will activate your account on the testnet and fund it with 10,000 XLM.

---

## Troubleshooting

Here are solutions to common integration and runtime errors:

| Error / Issue                               | Probable Cause                                                                                                       | Solution                                                                                                                                                                                                                                                                             |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Freighter wallet not found. Install...`    | The Freighter browser extension is missing or disabled in your browser.                                              | Install the extension from [freighter.app](https://www.freighter.app) and ensure it is active.                                                                                                                                                                                       |
| `Wrong network. Switch Freighter to...`     | Freighter is set to Mainnet (or another network) while `StellarProvider` is configured to `testnet` (or vice versa). | Open Freighter settings, select **Preferences** -> **Active Network**, and select the network configured in `StellarProvider`.                                                                                                                                                       |
| `Failed to fetch balance`                   | The Stellar address has not been funded yet and does not exist on the ledger.                                        | Use the [Stellar Lab Friendbot](https://laboratory.stellar.org/#friendbot) to fund the address with testnet XLM before attempting to read its balance.                                                                                                                               |
| `Transaction failed` (e.g., during payment) | Insufficient balance, invalid destination address, missing asset trustline, or network timeout.                      | 1. Ensure the sender has enough XLM to cover the payment amount and the base transaction fee (0.00001 XLM).<br>2. Confirm the destination address is valid and exists on the active network.<br>3. Check developer console logs for the specific transaction error XDR.              |
| Error / Issue                               | Probable Cause                                                                                                       | Solution                                                                                                                                                                                                                                                                             |
| :---                                        | :---                                                                                                                 | :---                                                                                                                                                                                                                                                                                 |
| `Freighter wallet not found. Install...`    | The Freighter browser extension is missing or disabled in your browser.                                              | Install the extension from [freighter.app](https://www.freighter.app) and ensure it is active.                                                                                                                                                                                       |
| `Wrong network. Switch Freighter to...`     | Freighter is set to Mainnet (or another network) while `StellarProvider` is configured to `testnet` (or vice versa). | Open Freighter settings, select **Preferences** -> **Active Network**, and select the network configured in `StellarProvider`.                                                                                                                                                       |
| `Failed to fetch balance`                   | The Stellar address has not been funded yet and does not exist on the ledger.                                        | Use the [Stellar Lab Friendbot](https://laboratory.stellar.org/#friendbot) to fund the address with testnet XLM before attempting to read its balance.                                                                                                                               |
| `Transaction failed` (e.g., during payment) | Insufficient balance, invalid destination address, missing asset trustline, or network timeout.                      | 1. Ensure the sender has enough XLM to cover the payment amount and the base transaction fee (0.00001 XLM).<br>2. Confirm the destination address is valid and exists on the active network.<br>3. Check developer console logs for the specific transaction error XDR.              |
| `TX_TIMEOUT` (HTTP 504 Gateway Timeout)     | Horizon timed out waiting for ledger inclusion, but the transaction may still succeed.                               | The error includes a transaction hash. Poll `useTransaction(hash)` to check the actual status. Never rebuild and resubmit — the original transaction may have landed. See [useSendPayment docs](docs/hooks/use-send-payment.md#what-to-do-on-timeout-http-504) for a worked example. |

---

## Hooks

### Wallet and network

| Hook                  | Description                                                                            |
| --------------------- | -------------------------------------------------------------------------------------- |
| `useWallet`           | Connect / disconnect a wallet, expose address, network, and network-mismatch detection |
| `useAvailableWallets` | List the wallets this device can connect, each checked independently                   |
| `useSignMessage`      | Sign a message with the wallet (SEP-53); `verifyMessage` checks it anywhere            |
| `useNetwork`          | Current network, Horizon and Soroban RPC URLs, and the active network passphrase       |

### Reading account state

| Hook                  | Description                                                               |
| --------------------- | ------------------------------------------------------------------------- |
| `useBalance`          | XLM or any asset balance for an address, with optional polling            |
| `useAccount`          | Full account info — balances, sequence, signers, thresholds               |
| `useAccountExists`    | Whether an account is funded on the network, without throwing on a 404    |
| `useResolveRecipient` | Resolve a G, M or federated address, with the memo `useSendPayment` takes |
| `useAsset`            | Asset metadata — supply, issuer, home domain, flags                       |
| `useClaimableBalance` | Claimable balances available to an account                                |

### History

| Hook                    | Description                                                       |
| ----------------------- | ----------------------------------------------------------------- |
| `usePayments`           | Paginated payment history for an account                          |
| `usePaymentHistory`     | Payment history with server-side filtering by asset and direction |
| `useTransactionHistory` | Paginated transaction history for an account                      |
| `useOperations`         | Every operation of an account or transaction, normalized by type  |
| `useTrades`             | Trade history for an account or an asset pair                     |
| `useTradeAggregations`  | OHLCV buckets for a market, for price charts                      |
| `useTransaction`        | Fetch and watch a single transaction by hash                      |

### Moving value

| Hook                        | Description                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `useSendPayment`            | Send XLM or any issued asset — builds, signs, and submits                          |
| `useSubmitOperations`       | Send 1 to 100 operations in one transaction, with one signature                    |
| `useFeeBump`                | Wrap a signed transaction in a fee bump paid by the connected wallet               |
| `useAddTrustline`           | Open a trustline to an issued asset                                                |
| `useRemoveTrustline`        | Remove an empty trustline, refusing one that still holds funds or offers           |
| `usePaymentPaths`           | Quote a conversion: discover strict-send / strict-receive paths and rates          |
| `usePathPayment`            | Execute a path payment — Stellar's built-in swap, with a slippage bound            |
| `useCreateClaimableBalance` | Send funds that one to ten claimants can claim later, with time conditions         |
| `useClaimClaimableBalance`  | Claim one or more pending balances in one transaction                              |
| `useAccountMerge`           | Close an account and move its XLM, after checking nothing blocks the merge         |
| `useManageData`             | Set, update or remove an account data entry (64-byte limits)                       |
| `useSetOptions`             | Manage signers, thresholds and home domain, refusing changes that lock the account |

### Soroban and anchors

| Hook                  | Description                                                      |
| --------------------- | ---------------------------------------------------------------- |
| `useSorobanContract`  | Simulate a read call on any deployed Soroban contract            |
| `useSorobanWrite`     | Simulate, sign and submit a contract call                        |
| `useSorobanRestore`   | Restore archived contract data a call needs, then call again     |
| `useContractData`     | Read a contract storage entry and its expiry, without a call     |
| `useToken`            | SEP-41 token balance and metadata, with transfer and approve     |
| `useContractEvents`   | Read events emitted by a Soroban contract                        |
| `useAnchor`           | Resolve an anchor's `stellar.toml` (SEP-1) from a home domain    |
| `useSep12`            | Read and submit a customer's KYC details to an anchor (SEP-12)   |
| `useSep38Quote`       | Get indicative prices and firm quotes from an anchor (SEP-38)    |
| `useFederationLookup` | Resolve a federated address (`name*domain.com`) to an account ID |

---

## Caching and request deduplication

Every read hook goes through a shared query cache, so mounting the same hook in
three components produces **one** Horizon request, not three. The cache is
created per `StellarProvider` and needs no setup.

Two timings govern it, both in milliseconds:

- **`staleTime`** (default `30_000`) — how long fetched data counts as fresh.
  Within this window a re-mount serves from cache without a network request.
- **`gcTime`** (default `300_000`) — how long an entry survives after the last
  hook using it unmounts. This is what makes navigating away and back instant.

```tsx
<StellarProvider network="testnet" queryConfig={{ staleTime: 60_000, gcTime: 600_000 }}>
  <App />
</StellarProvider>
```

### Stale-while-revalidate

When a refresh fails, hooks **keep the last known-good data** and surface the
error alongside it. Public Horizon rate-limits aggressively, and blanking the
display on every transient 429 would make a polling balance strobe between real
and empty. Read `error` to show a warning, and `lastUpdated` to say how old the
data is:

```tsx
const { balance, error, lastUpdated } = useBalance({ address, watch: true })

// `balance` still holds the last good value even while `error` is set.
if (error) return <Stale value={balance} asOf={lastUpdated} reason={error.message} />
```

---

---

## Error handling

Every hook exposes `error` as a typed `StellarError | null` rather than a raw
string. A `StellarError` is a real `Error` subclass with two extra fields:

- `code` — a stable, machine-readable [`StellarErrorCode`](packages/core/src/errors/codes.ts) (e.g. `NO_TRUSTLINE`, `INSUFFICIENT_BALANCE`, `WALLET_REQUEST_REJECTED`, `RATE_LIMITED`, `ACCOUNT_NOT_FOUND`, `NETWORK_ERROR`, `UNKNOWN`).
- `message` — a human-readable string you can render directly.

```tsx
import { useSendPayment } from "use-stellar"

function Send() {
  const { send, error } = useSendPayment()

  // Render the message...
  if (error) return <p>{error.message}</p>

  // ...or branch on the stable code.
  // if (error?.code === "NO_TRUSTLINE") { /* prompt to add a trustline */ }
}
```

Any thrown value can be normalised with the shared helpers, which are also
exported for advanced use:

```ts
import { toStellarError, createStellarError } from "use-stellar"

const stellarError = toStellarError(unknownThrownValue) // → StellarError
throw createStellarError("WALLET_NOT_CONNECTED") // build one directly
```

---

## Examples

### React Native (Expo)

A testnet Expo development-build example lives at [`examples/react-native-expo`](examples/react-native-expo). It wires `@use-stellar/react-native` (workspace) with polyfills, `StellarProvider`, a `use-stellar` deep-link scheme, and screens for connect, balance/account, payment history, and send payment. WalletConnect `projectId` is read from `EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID` and is never committed.

```bash
pnpm install
pnpm --filter use-stellar build
cp examples/react-native-expo/.env.example examples/react-native-expo/.env
pnpm --filter @use-stellar/example-react-native-expo start
```

See the example [README](examples/react-native-expo/README.md) for development-build and `npx expo export` steps.

### Check a balance

```tsx
import { useBalance } from "use-stellar"

function Balance() {
  const { balance, loading, error } = useBalance({
    address: "G...", // or omit to use connected wallet address
    asset: "XLM",
    watch: true, // auto-refresh every 10s
  })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>
  return <p>{balance} XLM</p>
}
```

### Send a payment

```tsx
import { useState } from "react";
import { useSendPayment, useWallet } from "use-stellar";

export function SendPaymentExample() {
  const { send, loading, error, result } = useSendPayment();

  const handleSend = async () => {
    try {
      // Triggering the payment action with all required/common configuration
      await send({
        to: "GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR",
        asset: "XLM",
        amount: "1.5",
        memo: "Sample payment",
      });
    } catch (err) {
      // Errors can be caught here, or read directly from the `error` state property.
      console.error("Payment failed:", err);
    }
  };

  return (
    <div>
      {/* Triggering payment action & handling loading state */}
      <button onClick={handleSend} disabled={loading}>
        {loading ? "Sending..." : "Send 1.5 XLM"}
      </button>

      {/* Handling success response */}
      {result?.status === "success" && (
        <p style={{ color: "green" }}>
          Success! Transaction Hash: <code>{result.hash}</code>
        </p>
      )}

      {/* Handling errors/failures */}
      {error && (
        <p style={{ color: "red" }}>
          Payment failed: {error.message}
        </p>
export default function SendPaymentReadmeExample() {
  const { connected, connect } = useWallet();
  const { send, loading, error, result, reset } = useSendPayment();

  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");

  // 1. Gate on wallet connection
  if (!connected) {
    return (
      <div style={{ padding: 24 }}>
        <h2>useSendPayment — README Example</h2>
        <p>Connect your wallet to try the payment flow.</p>
        <button onClick={() => connect("freighter")}>Connect Wallet</button>
      </div>
    );
  }

  // 2. Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    reset(); // Clear previous error / result

    try {
      const outcome = await send({
        to,
        asset: "XLM",        // Required — "XLM" or { code: "USDC", issuer: "G..." }
        amount,               // Required — must be a string, e.g. "10"
        memo: "test payment", // Optional
      });
      console.log("Transaction hash:", outcome.hash);
    } catch (err) {
      // Error is also available via the `error` return value
      console.error("Payment failed:", err);
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 480 }}>
      <h2>useSendPayment — README Example</h2>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 12 }}>
          <label>
            Destination address
            <br />
            <input
              placeholder="G..."
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
              style={{ width: "100%", padding: 8, marginTop: 4 }}
            />
          </label>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label>
            Amount (XLM)
            <br />
            <input
              type="number"
              placeholder="10"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              min="0"
              step="0.0000001"
              required
              style={{ width: "100%", padding: 8, marginTop: 4 }}
            />
          </label>
        </div>

        {/* 3. Disable button and show loading state */}
        <button type="submit" disabled={loading} style={{ padding: "8px 16px" }}>
          {loading ? "Waiting for signature..." : "Send XLM"}
        </button>
      </form>

      {/* 4. Handle success */}
      {result?.status === "success" && (
        <p style={{ color: "green", marginTop: 12 }}>
          ✅ Success! Hash: <code>{result.hash}</code>
        </p>
      )}

      {/* 5. Handle errors with specific error codes */}
      {error && (
        <div style={{ color: "red", marginTop: 12 }}>
          <p>❌ {error.message}</p>
          {error.code === "WALLET_NOT_CONNECTED" && (
            <p>Please connect your wallet first.</p>
          )}
          {error.code === "INSUFFICIENT_BALANCE" && (
            <p>You don't have enough XLM to complete this payment.</p>
          )}
        </div>
      )}
    </div>
  );
}
```

### Watch a transaction

```tsx
import { useTransaction } from "use-stellar"

function TxStatus({ hash }: { hash: string }) {
  const { transaction } = useTransaction({ hash, watch: true })

  return <p>Status: {transaction?.status ?? "pending"}</p>
}
```

### Load account info

```tsx
import { useAccount } from "use-stellar"

function Account() {
  const { account, loading } = useAccount()

  if (loading || !account) return null

  return (
    <div>
      <p>Sequence: {account.sequence}</p>
      <p>Subentries: {account.subentryCount}</p>
      <p>Balances: {account.balances.length}</p>
    </div>
  )
}
```

### Paginated payment history

```tsx
import { usePayments } from "use-stellar"

function PaymentHistory() {
  const { payments, loading, hasNext, fetchNext } = usePayments({ limit: 20 })

  if (loading) return <p>Loading...</p>

  return (
    <div>
      <ul>
        {payments.map(p => (
          <li key={p.id}>
            {p.direction === "incoming" ? "+" : "-"}
            {p.amount} {p.asset === "XLM" ? "XLM" : p.asset.code}
          </li>
        ))}
      </ul>
      {hasNext && <button onClick={fetchNext}>Load more</button>}
    </div>
  )
}
```

---

## StellarProvider

Wrap your app once at the root:

```tsx
import { StellarProvider } from "use-stellar"

;<StellarProvider network="testnet">
  <App />
</StellarProvider>
```

| Prop            | Type                                                | Default     | Description                                                                                           |
| --------------- | --------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| `network`       | `"testnet" \| "mainnet" \| "futurenet" \| "custom"` | `"testnet"` | Which network to talk to. The first three ship SDF endpoints and a passphrase; `"custom"` ships none. |
| `networkConfig` | `CustomNetworkConfig`                               | —           | Override `horizonUrl` and `sorobanUrl` (both required together), and optionally `networkPassphrase`.  |
| `queryConfig`   | `{ staleTime?: number; gcTime?: number }`           | see below   | Cache timings, in milliseconds. Defaults: `staleTime` 30 000, `gcTime` 300 000.                       |
| `autoConnect`   | `boolean \| AutoConnectOptions`                     | `false`     | Restore the previous wallet session on mount, without ever popping an approval dialog on page load.   |

### A private or local node

`networkConfig` overrides the endpoints for any network. `networkPassphrase` is
optional on a known network and **required** when `network="custom"` — a custom
network with no passphrase throws at render rather than signing against the
wrong chain.

```tsx
// A private node on a known network.
<StellarProvider
  network="mainnet"
  networkConfig={{
    horizonUrl: "https://horizon.my-node.com",
    sorobanUrl: "https://rpc.my-node.com",
  }}
/>

// A local standalone container.
<StellarProvider
  network="custom"
  networkConfig={{
    horizonUrl: "http://localhost:8000",
    sorobanUrl: "http://localhost:8000/soroban/rpc",
    networkPassphrase: "Standalone Network ; February 2017",
  }}
/>
```

### Session restore

`autoConnect` is off by default. When enabled, `useWallet` reconnects only if
the wallet can do so **without** a fresh approval prompt; if a prompt would be
required it restores intent instead — the wallet is pre-selected and the user
still clicks Connect.

```tsx
<StellarProvider autoConnect />
<StellarProvider autoConnect={{ enabled: true, persistAddress: true }} />
```

### Fees

`useSendPayment`, `useAddTrustline`, and `usePathPayment` bid from the network's
**current** base fee multiplied by `DEFAULT_FEE_MULTIPLIER` (10), rather than
pinning to the SDK's `BASE_FEE` constant — that constant is the network minimum,
which gets rejected during congestion. A fee is a maximum bid, not a charge: the
network takes only what it needs, so a generous bid costs nothing on a quiet
ledger. Override per call:

```ts
await send({ to, asset: "XLM", amount: "10", feeMultiplier: 50 }) // bid harder
await send({ to, asset: "XLM", amount: "10", fee: "100000" }) // pin exactly
```

---

## Next.js App Router (SSR)

`use-stellar` is a **client library**. Every export calls client-only React APIs (e.g. `createContext`, `useState`) at module scope, so the package is built with a `"use client"` directive emitted at the top of the bundle. That directive is included for you automatically — you do **not** need to add it yourself. However, because the directive is emitted for the module, the package can only be meaningfully imported from a client boundary: import it from a module that already carries `"use client"`, or from a component that is otherwise client-side (e.g. inside a `"use client"` provider wrapper or an event handler).

Importing `use-stellar` directly from a Server Component will still fail — the `"use client"` directive makes the library's modules client modules, which is the opposite of server-safe. Any component that renders `StellarProvider` or calls `useWallet`, `useSendPayment`, or other interactive hooks must therefore live on the client side.

### Pattern

Create a thin client wrapper for the provider and your interactive components:

```tsx
// app/providers.tsx
"use client"
import { StellarProvider } from "use-stellar"

export function Providers({ children }: { children: React.ReactNode }) {
  return <StellarProvider network="testnet">{children}</StellarProvider>
}
```

```tsx
// app/layout.tsx
import { Providers } from "./providers"

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
```

```tsx
// app/wallet-button.tsx
"use client"
import { useWallet } from "use-stellar"

export function WalletButton() {
  const { connect, disconnect, connected, address } = useWallet()

  return connected ? (
    <button onClick={disconnect}>{address}</button>
  ) : (
    <button onClick={() => connect()}>Connect Freighter</button>
  )
}
```

### Server-side behaviour

| Hook                                                     | Server-side behaviour                                           |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| `StellarProvider`                                        | Renders normally, no browser APIs used                          |
| `useWallet`                                              | Returns disconnected state; `connect()` sets a clear error      |
| `useBalance`, `useAccount`, `useTransaction`, `useAsset` | Fetch via Horizon — works server-side if an address is supplied |
| `useSendPayment`                                         | `send()` throws a clear error if called before hydration        |
| `useNetwork`                                             | Pure context read — always safe                                 |
| `isBrowser()`                                            | Utility exported for your own SSR guards                        |

---

## Supported wallets

| Wallet    | Status                                                                       |
| --------- | ---------------------------------------------------------------------------- |
| Freighter | ✅ Supported                                                                 |
| Albedo    | 🚧 In progress — adapter implemented, not yet wired into the wallet registry |
| LOBSTR    | Planned — open issue, contributions welcome                                  |
| Rabet     | Planned — open issue, contributions welcome                                  |
| xBull     | Planned — open issue, contributions welcome                                  |

---

## Project structure

```
use-stellar/
├── packages/
│   ├── core/       ← the hooks library (published to npm as use-stellar)
│   │   └── src/
│   │       ├── hooks/        ← one file per hook
│   │       ├── context/      ← StellarProvider
│   │       ├── types/        ← all TypeScript types
│   │       └── utils/        ← shared helpers
│   ├── vue/        ← Vue 3 composables (published as @use-stellar/vue, no React dependency)
│   └── demo/       ← Next.js demo app (live at use-stellar.dev)
└── .github/        ← CI, issue templates
```

### Using Vue instead of React?

See the [Vue guide](docs/guides/vue.md) — `@use-stellar/vue` is a separate
package with the same design (one shared cache, one plugin) and no React in
its dependency tree.

- [`useBalance`](docs/vue/use-balance.md)
- [`useAddTrustline`](docs/vue/use-add-trustline.md)
- [`usePathPayment`](docs/vue/use-path-payment.md)

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). All contributions welcome — new hooks, new wallets, tests, docs. TypeScript only — no Rust or blockchain expertise needed.

---

## Roadmap

Checked against the `dev` branch. Items marked **dev only** are merged but not yet in a release on npm (`use-stellar@0.2.3`, `@use-stellar/vue@0.2.3`, `@use-stellar/react-native@0.2.2`). See [CHANGELOG.md](./CHANGELOG.md#unreleased) for what the next release adds.

### Done

- [x] `useWallet` — connect / disconnect, network-mismatch detection
- [x] Wallets: Freighter, Albedo, xBull, Rabet, HOT and Trezor, registered by default
- [x] LOBSTR through WalletConnect, after `configureLobstrAdapter({ projectId })` — **dev only** (0.2.3 has the adapter but `connect("lobstr")` fails with `WALLET_UNSUPPORTED`)
- [x] `useBalance` — XLM and issued asset balances, with polling
- [x] `useAccount` and `useAccountExists` — account info and funding status
- [x] `useSendPayment` and `usePathPayment` — sign and submit payments
- [x] `useTransaction` and `useTransactionHistory` — fetch by hash, paginated history
- [x] `usePayments`, `usePaymentHistory` and `useStreamPayments` — payment history and live streaming
- [x] `useClaimableBalance` — claimable balances
- [x] `useNetwork`, `useFeeStats` — network config and fee stats
- [x] `useAsset`, `useFederationLookup`, `useAnchor` — asset metadata, federation, `stellar.toml`
- [x] `useOrderbook`, `useOffers`, `useManageOffer`, `useTrades`, `usePaymentPaths` — DEX data and offers
- [x] `useAddTrustline` — add, update and remove trustlines (`limit: "0"` removes)
- [x] `useCreateAccount` and `useSep10Auth`
- [x] `useSorobanContract` — read contract state by simulation
- [x] `useSorobanWrite` — signed Soroban contract invocations
- [x] `useContractEvents` — poll contract events
- [x] `useFriendbot`, `useLiquidityPool` and `useLiquidityPoolActions` — **dev only**
- [x] `useContractData` — read contract storage and its expiry without a method call — **dev only**
- [x] `useToken` — SEP-41 token balance, metadata, transfer, approve and allowance — **dev only**
- [x] `useTradeAggregations` — OHLCV buckets for price charts — **dev only**
- [x] React Native — `@use-stellar/react-native`, see [docs/react-native](./docs/react-native/installation.md)
- [x] `@use-stellar/vue` — Vue 3 composables. 0.2.3 on npm has nine (`useBalance`, `useClaimableBalance`, `useAddTrustline`, `useContractEvents`, `usePathPayment`, `usePaymentHistory`, `usePayments`, `useSendPayment`, `useSorobanContract`); `dev` has 29, including the DEX, trustline, account creation, SEP-10 and Soroban write composables. See [docs/vue](./docs/vue/index.md).

### In progress

- [ ] `@use-stellar/svelte` — Svelte 5 runes. `dev` has the runtime context, wallet (with session restore), `useSendPayment`, `useAddTrustline`, `usePathPayment`, `useSorobanContract` and `useContractEvents`, SSR-safe for SvelteKit; not on npm yet. See [docs/svelte](./docs/svelte/getting-started.md) and the [svelte issues](https://github.com/RaceeyXo/use-stellar/issues?q=is%3Aissue+is%3Aopen+label%3Asvelte).
- [ ] Vue parity tests for the newer composables — [vue issues](https://github.com/RaceeyXo/use-stellar/issues?q=is%3Aissue+is%3Aopen+label%3Avue)
- [ ] `@stellar/stellar-sdk` 17 — [#682](https://github.com/RaceeyXo/use-stellar/issues/682)
- [ ] Wallet fixes — [wallets issues](https://github.com/RaceeyXo/use-stellar/issues?q=is%3Aissue+is%3Aopen+label%3Awallets)

All upcoming work is in the [open issues](https://github.com/RaceeyXo/use-stellar/issues).

---

## License

[Apache-2.0](LICENSE)
