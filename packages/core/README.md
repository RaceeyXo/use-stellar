# use-stellar

> React hooks for building on the Stellar network.

`use-stellar` is a collection of React hooks that abstract the [Stellar SDK](https://github.com/stellar/js-stellar-sdk) and wallet APIs into a simple, typed interface. Instead of writing hundreds of lines of boilerplate to connect a wallet, fetch balances, or submit transactions, you get clean hooks that handle all of that for you.

```tsx
import { useWallet, useBalance, useSendPayment } from "use-stellar"

function PayButton() {
  const { connected, connect } = useWallet()
  const { balance } = useBalance()
  const { send, loading } = useSendPayment()

  if (!connected) {
    return <button onClick={() => connect()}>Connect wallet</button>
  }

  return (
    <div>
      <p>Balance: {balance} XLM</p>
      <button onClick={() => send({ to: "G...", asset: "XLM", amount: "10" })} disabled={loading}>
        {loading ? "Sending..." : "Send 10 XLM"}
      </button>
    </div>
  )
}
```

---

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
  - [React Native and Vue](#react-native-and-vue)
- [Quick start](#quick-start)
- [Wallet setup & funding](#wallet-setup--funding)
- [Provider setup](#provider-setup)
- [Caching](#caching)
- [Restoring a wallet session](#restoring-a-wallet-session)
- [Hooks](#hooks)
  - [useWallet](#usewallet)
  - [useBalance](#usebalance)
  - [useAccount](#useaccount)
  - [useSendPayment](#usesendpayment)
  - [useTransaction](#usetransaction)
  - [usePayments](#usepayments)
  - [useClaimableBalance](#useclaimablebalance)
  - [useNetwork](#usenetwork)
  - [useAsset](#useasset)
  - [useSorobanContract](#usesorobancontract)
  - [Additional hooks](#additional-hooks)
- [Next.js App Router (SSR)](#nextjs-app-router-ssr)
- [TypeScript](#typescript)
- [Network configuration](#network-configuration)
- [Error handling](#error-handling)
- [Supported wallets](#supported-wallets)
- [Contributing](#contributing)
- [License](#license)

---

## Requirements

Before installing `use-stellar`, make sure your project meets these requirements:

| Requirement           | Version      |
| --------------------- | ------------ |
| Node.js               | 20 or later  |
| React                 | 18 or later  |
| TypeScript (optional) | 5.0 or later |

`react` is an optional peer dependency so non-React adapters can use the React-free `use-stellar/core` entry without installing React. The main `use-stellar` entry exports React hooks and requires React 18 or later.
`react-dom` is an optional peer: it is only needed on the web, so a React Native app does not have to install it.

Read hooks (`useBalance`, `useAccount`, `usePayments`, …) need no wallet at all — pass an `address`. Connecting and signing need a wallet; see [Supported wallets](#supported-wallets).

---

## Installation

Install `use-stellar`, plus the SDK of the wallet you want to connect:

```bash
# npm
npm install use-stellar @stellar/freighter-api

# pnpm
pnpm add use-stellar @stellar/freighter-api

# yarn
yarn add use-stellar @stellar/freighter-api
```

Wallet SDKs are **optional peer dependencies**, so you only install what you use:

| Wallet        | Install                                        |
| ------------- | ---------------------------------------------- |
| Freighter     | `@stellar/freighter-api`                       |
| Albedo        | `@albedo-link/intent`                          |
| xBull         | `@creit.tech/xbull-wallet-connect`             |
| HOT Wallet    | `@hot-wallet/sdk`                              |
| Trezor        | `@trezor/connect`                              |
| Rabet         | nothing — the browser extension injects itself |
| WalletConnect | `@walletconnect/sign-client`                   |

Connecting to a wallet whose SDK is not installed fails with a `WALLET_NOT_INSTALLED` error that names the package to add — not with a bundler error.

> **Note:** `@stellar/stellar-sdk` is a regular dependency and is installed for you. Add it to your own `package.json` only if you import from it directly (for example to build `Asset` or `xdr` values).

### React Native and Vue

The same hooks power two companion packages, published separately so web apps never install native or Vue code:

| Package                                                                                | For                                                                                                                                                             |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@use-stellar/react-native`](https://www.npmjs.com/package/@use-stellar/react-native) | React Native and Expo. Adds AppState, NetInfo and AsyncStorage wiring, Hermes polyfills, mobile WalletConnect and deep-link signing on top of these same hooks. |
| [`@use-stellar/vue`](https://www.npmjs.com/package/@use-stellar/vue)                   | Vue 3 and Nuxt. Composables built on `use-stellar/core`.                                                                                                        |

Both use `use-stellar` as a peer dependency, so an app has one copy of it.

---

## Quick start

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

### 3. Read XLM balance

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
> **Safety Note:** Always test your application on the Stellar Testnet. Never use real XLM or real assets during development.

```tsx
import { useSendPayment } from "use-stellar"

export function SendPayment() {
  const { send, loading, error, result } = useSendPayment()

  const handlePayment = async () => {
    try {
      const outcome = await send({
        to: "GDLUW7G2E66W4J...", // a valid testnet destination address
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
2. **Switch Freighter to Testnet**: Open Freighter, click the gear icon (Settings) → **Preferences** → **Active Network** → **Test Network**.
3. **Fund your account**: Copy your Stellar public address from Freighter (starts with `G`), then paste it into the [Stellar Laboratory Friendbot](https://laboratory.stellar.org/#friendbot) and click **Get test network lumens**. This funds the account with 10,000 test XLM.

---

## Provider setup

Every hook in `use-stellar` reads its configuration from `StellarProvider`. You must wrap your application — or at minimum the part that uses Stellar hooks — in this provider.

### Props

| Prop                 | Type                                                      | Default                                  | Description                                                                                                                                                                                                              |
| -------------------- | --------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `network`            | `"testnet"` \| `"mainnet"` \| `"futurenet"` \| `"custom"` | `"testnet"`                              | The Stellar network to connect to. The first three ship SDF endpoints and a passphrase; `"custom"` ships none, so `networkConfig` must supply all three fields.                                                          |
| `networkConfig`      | `CustomNetworkConfig`                                     | —                                        | Optional override for `horizonUrl` and `sorobanUrl` (both required together) and `networkPassphrase`. When omitted, the built-in SDF public endpoints are used. `networkPassphrase` is required when `network="custom"`. |
| `queryConfig`        | `{ staleTime?: number; gcTime?: number }`                 | `{ staleTime: 30_000, gcTime: 300_000 }` | Cache timings in milliseconds. See [Caching](#caching).                                                                                                                                                                  |
| `autoConnect`        | `boolean` \| `AutoConnectOptions`                         | `false`                                  | Restore the previous wallet session on mount, without ever popping an approval dialog on page load.                                                                                                                      |
| `transactionTimeout` | `number`                                                  | `30`                                     | Seconds a transaction built by the write hooks stays valid. The clock starts before the wallet is asked to sign, so raise it where signing is slow (a hardware wallet, or a mobile hand-off to a wallet app).            |
| `platform`           | `PlatformCapabilities`                                    | detected                                 | Declare the platform instead of detecting it. Web apps never need this; `@use-stellar/react-native` sets it for you.                                                                                                     |
| `children`           | `ReactNode`                                               | —                                        | Your application                                                                                                                                                                                                         |

### Example

```tsx
import { StellarProvider } from "use-stellar";

// Development — connect to testnet
<StellarProvider network="testnet">
  <App />
</StellarProvider>

// Production — connect to mainnet
<StellarProvider network="mainnet">
  <App />
</StellarProvider>
```

> **Testnet vs mainnet:** Testnet uses fake tokens and is free to use. Use it during development. Mainnet uses real tokens with real value. Never test on mainnet.

---

## Caching

Every read hook resolves through a shared query cache created per
`StellarProvider`. There is nothing to install and nothing to wire up.

Two things follow from it:

**Requests are deduplicated.** Three components calling
`useBalance({ address })` with the same address produce one Horizon request, not
three. A fetch already in flight for a key is awaited rather than reissued.

**Data survives a remount.** Navigating away from a page and back re-uses the
cached entry instead of refetching, as long as it is still within `gcTime`.

### Timings

| Option      | Default   | Meaning                                                                                                                               |
| ----------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `staleTime` | `30_000`  | How long (ms) fetched data counts as fresh. Within it, a mount serves from cache with no request. Set `0` to always refetch on mount. |
| `gcTime`    | `300_000` | How long (ms) an entry is kept after the last hook using it unmounts. Set `0` to evict immediately.                                   |

```tsx
<StellarProvider network="testnet" queryConfig={{ staleTime: 60_000, gcTime: 600_000 }}>
  <App />
</StellarProvider>
```

### Stale-while-revalidate

When a refresh fails, hooks **keep the last known-good data** and expose the
error alongside it, rather than clearing both.

This is deliberate. Public Horizon rate-limits aggressively, and
`useBalance({ watch: true })` polls every 10 seconds by default. Clearing the
data on a failed poll would strobe a balance display between the real value and
empty for as long as the page stayed open. The data is stale, not wrong — and a
consumer is better served by a slightly old balance with a warning than by
nothing.

`lastUpdated` is preserved for the same reason: it is the only signal you have
to render "as of 30 seconds ago".

```tsx
const { balance, error, lastUpdated } = useBalance({ address, watch: true })

// `balance` still holds the last good value while `error` is set.
if (error) {
  return <StaleBalance value={balance} asOf={lastUpdated} reason={error.message} />
}
```

The one exception is a _first_ fetch that fails: there is no good data to keep,
so `data` stays `null` and only `error` is set.

### Rate limits, offline, and background tabs

**Rate limits are retried for you.** A `429` from Horizon is retried up to three
times, waiting exactly as long as its `Retry-After` header asks. Other failures
(`404`, `400`, …) are not retried — they would fail the same way again.

**Offline pauses queries instead of failing them.** While the browser reports no
connection, no request is started and cached data stays on screen; a request cut
off mid-flight does not replace good data with a network error. When the
connection returns, stale queries refetch once.

**Write hooks fail fast when offline.** `useSendPayment`, `useAddTrustline` and
the other signing hooks reject immediately with `NETWORK_ERROR` — before anything
is built or signed. A signed transaction is never queued for later: replaying one
after the user has moved on is how a payment goes out twice.

**Polling pauses in a hidden tab.** Hooks with `watch: true` stop polling while
the page is in the background and catch up when it becomes visible again.

`onlineManager` and `focusManager` are exported if you need to feed these signals
from your own source (they are what the React Native package plugs into):

```ts
import { onlineManager, focusManager } from "use-stellar"

onlineManager.isOnline() // false only when the platform says "offline"
focusManager.setFocused(false) // e.g. from a custom visibility signal
```

---

## Restoring a wallet session

By default a page reload starts disconnected. Pass `autoConnect` to restore the
previous session on mount:

```tsx
<StellarProvider network="testnet" autoConnect>
  <App />
</StellarProvider>
```

It never raises an approval dialog on page load. If the wallet can reconnect
silently (the site is already approved), `useWallet` comes back connected. If
reconnecting would prompt, the session is restored as _intent_ only —
`restoredWallet` tells you which wallet to pre-select, and the user clicks:

```tsx
const { connected, restoredWallet, connect } = useWallet()

if (!connected && restoredWallet) {
  return <button onClick={() => connect(restoredWallet)}>Reconnect {restoredWallet}</button>
}
```

| Option           | Default   | Meaning                                                                                          |
| ---------------- | --------- | ------------------------------------------------------------------------------------------------ |
| `enabled`        | `false`   | Restore the session on mount. `autoConnect` alone is shorthand for `{ enabled: true }`.          |
| `persistAddress` | `false`   | Also store the public address, so a UI can show it before the wallet answers.                    |
| `storage`        | `"local"` | `"local"`, `"session"`, or any object with `getItem` / `setItem` / `removeItem` (sync or async). |

Only the wallet type — and, if you opt in, the public address — is stored.
Nothing secret is ever persisted; a wallet adapter holds no key material.

---

## Hooks

### useWallet

Connects and disconnects a Stellar wallet. Exposes the connected address, connection state, and detects when the wallet extension is on a different network than the provider.

#### Usage

```tsx
import { useWallet } from "use-stellar"

function MyComponent() {
  const {
    connected, // boolean — whether a wallet is connected
    connecting, // boolean — true while the connection is in progress
    address, // string | null — the connected Stellar address (G...)
    network, // "testnet" | "mainnet" | null — network from StellarProvider
    wallet, // "freighter" | "albedo" | "lobstr" | "rabet" | null
    walletName, // string | null — display name of the connected wallet (e.g. "Freighter")
    walletNetwork, // "testnet" | "mainnet" | null — the network the wallet extension itself is on
    isNetworkMismatch, // boolean — true when walletNetwork differs from the provider's network
    error, // StellarError | null — the last connection/signing error
    connect, // (wallet?: WalletType) => Promise<void>
    disconnect, // () => void
    refreshWalletNetwork, // () => Promise<void> — re-check the wallet's active network
  } = useWallet()
}
```

#### Return values

| Property               | Type                                     | Description                                                                        |
| ---------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `connected`            | `boolean`                                | `true` if a wallet is currently connected                                          |
| `connecting`           | `boolean`                                | `true` while a wallet connection is in progress                                    |
| `address`              | `string \| null`                         | The connected wallet's Stellar address, or `null` if disconnected                  |
| `network`              | `StellarNetwork \| null`                 | The network configured on `StellarProvider`                                        |
| `wallet`               | `WalletType \| null`                     | Which wallet is connected (`"freighter"`, etc.)                                    |
| `walletName`           | `string \| null`                         | Human-readable name of the connected wallet, e.g. `"Freighter"`                    |
| `walletNetwork`        | `StellarNetwork \| null`                 | The network the wallet extension itself reports being on                           |
| `isNetworkMismatch`    | `boolean`                                | `true` when the connected wallet is on a different network than `StellarProvider`  |
| `error`                | `StellarError \| null`                   | The error from the last failed connection or network check                         |
| `connect`              | `(wallet?: WalletType) => Promise<void>` | Call this to initiate wallet connection                                            |
| `disconnect`           | `() => void`                             | Call this to disconnect the wallet                                                 |
| `refreshWalletNetwork` | `() => Promise<void>`                    | Re-checks the wallet's active network (Freighter only) and updates `walletNetwork` |

#### Parameters

`connect` accepts an optional wallet type:

```tsx
connect() // defaults to Freighter
connect("freighter") // explicitly use Freighter
```

> See [Supported wallets](#supported-wallets) — only Freighter is fully wired up today.

#### Network mismatch protection

If a user connects their wallet while it's set to a different network than your `StellarProvider` (e.g. wallet on Mainnet, app configured for Testnet), `isNetworkMismatch` becomes `true`. `useSendPayment` also checks this automatically and throws a clear error before ever building a transaction, so a mismatched signature can't silently land on the wrong network.

```tsx
import { useWallet } from "use-stellar"

function NetworkWarning() {
  const { isNetworkMismatch, walletNetwork, network, refreshWalletNetwork } = useWallet()

  if (!isNetworkMismatch) return null

  return (
    <p style={{ color: "red" }}>
      Your wallet is on {walletNetwork}, but this app is on {network}. Switch networks in your
      wallet, then <button onClick={refreshWalletNetwork}>refresh</button>.
    </p>
  )
}
```

#### Examples

**Basic connect / disconnect button:**

```tsx
import { useWallet } from "use-stellar"

export function ConnectButton() {
  const { connected, connecting, address, error, connect, disconnect } = useWallet()

  if (connecting) {
    return <button disabled>Connecting...</button>
  }

  if (connected) {
    return (
      <button onClick={disconnect}>
        {address!.slice(0, 4)}...{address!.slice(-4)}
      </button>
    )
  }

  return (
    <>
      <button onClick={() => connect()}>Connect wallet</button>
      {error && <p className="error">{error.message}</p>}
    </>
  )
}
```

**Gate content behind wallet connection:**

```tsx
import { useWallet } from "use-stellar"

export function ProtectedPage() {
  const { connected, connect } = useWallet()

  if (!connected) {
    return (
      <div>
        <p>You need to connect your wallet to continue.</p>
        <button onClick={() => connect()}>Connect Freighter</button>
      </div>
    )
  }

  return <div>Welcome! You are connected.</div>
}
```

---

### useBalance

Fetches the balance of any Stellar asset for any address. Optionally polls for live updates.

#### Usage

```tsx
import { useBalance } from "use-stellar"

function MyComponent() {
  const {
    balance, // string | null — the balance of the requested asset
    balances, // Balance[] — all balances for the account
    loading, // boolean
    error, // StellarError | null
    lastUpdated, // Date | null — timestamp of the last successful fetch
    refetch, // () => void — manually re-fetch
  } = useBalance()
}
```

#### Options

Pass an options object to customise the behaviour:

| Option     | Type             | Default                  | Description                                                                  |
| ---------- | ---------------- | ------------------------ | ---------------------------------------------------------------------------- |
| `address`  | `string \| null` | Connected wallet address | The Stellar address to fetch balances for. Defaults to the connected wallet. |
| `asset`    | `Asset`          | `"XLM"`                  | The asset to return in `balance`. See [asset format](#asset-format).         |
| `watch`    | `boolean`        | `false`                  | When `true`, re-fetches automatically on `interval`                          |
| `interval` | `number`         | `10000`                  | Polling interval in ms, used only when `watch` is `true`                     |

#### Return values

| Property      | Type                   | Description                                                                                                                                |
| ------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `balance`     | `string \| null`       | The balance of the requested `asset`, as a decimal string (e.g. `"100.5000000"`). `null` if no trustline exists or address not loaded yet. |
| `balances`    | `Balance[]`            | All asset balances for the account                                                                                                         |
| `loading`     | `boolean`              | `true` while the first fetch is in progress                                                                                                |
| `error`       | `StellarError \| null` | Error from the failed fetch, if any                                                                                                        |
| `lastUpdated` | `Date \| null`         | Timestamp of the last successful fetch                                                                                                     |
| `refetch`     | `() => void`           | Manually trigger a re-fetch                                                                                                                |

#### Asset format

`useBalance` accepts an `asset` option that determines which balance is returned in `balance`. An asset is either:

```tsx
// Native XLM
asset: "XLM"

// Any issued asset (USDC, AQUA, etc.)
asset: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }
```

#### Examples

**XLM balance of the connected wallet:**

```tsx
import { useBalance } from "use-stellar"

export function XlmBalance() {
  const { balance, loading, error } = useBalance()

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return <p>XLM Balance: {balance ?? "0"}</p>
}
```

**USDC balance with live polling every 5s:**

```tsx
import { useBalance } from "use-stellar"

const USDC = {
  code: "USDC",
  issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
}

export function UsdcBalance() {
  const { balance, loading } = useBalance({ asset: USDC, watch: true, interval: 5000 })

  return <p>USDC Balance: {loading ? "..." : (balance ?? "0")}</p>
}
```

**Balance of a specific address:**

```tsx
const { balance } = useBalance({
  address: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN",
  asset: "XLM",
})
```

**All balances for an account:**

```tsx
const { balances } = useBalance()

return (
  <ul>
    {balances.map((b, i) => (
      <li key={i}>
        {b.asset === "XLM" ? "XLM" : b.asset.code}: {b.balance}
      </li>
    ))}
  </ul>
)
```

---

### useAccount

Fetches full account information from Horizon — balances, signers, sequence number, thresholds.

#### Usage

```tsx
import { useAccount } from "use-stellar"

function MyComponent() {
  const {
    account, // AccountInfo | null
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void
  } = useAccount()
}
```

#### Options

| Option    | Type             | Default                  | Description                                             |
| --------- | ---------------- | ------------------------ | ------------------------------------------------------- |
| `address` | `string \| null` | Connected wallet address | The address to fetch. Defaults to the connected wallet. |

#### `AccountInfo` shape

```ts
interface AccountInfo {
  address: string
  sequence: string // current sequence number
  balances: Balance[] // all asset balances
  subentryCount: number // number of subentries (trustlines, offers, etc.)
  thresholds: {
    lowThreshold: number
    medThreshold: number
    highThreshold: number
  }
  signers: {
    key: string // signer Stellar address
    weight: number
    type: string
  }[]
}
```

#### Examples

**Show full account info:**

```tsx
import { useAccount } from "use-stellar"

export function AccountDetails() {
  const { account, loading, error } = useAccount()

  if (loading) return <p>Loading account...</p>
  if (error) return <p>Error: {error.message}</p>
  if (!account) return <p>No account loaded</p>

  return (
    <div>
      <p>Address: {account.address}</p>
      <p>Sequence: {account.sequence}</p>
      <p>Subentries: {account.subentryCount}</p>
      <p>Signers: {account.signers.length}</p>
    </div>
  )
}
```

**Check if account has multiple signers (multisig):**

```tsx
const { account } = useAccount()
const isMultisig = account ? account.signers.length > 1 : false
```

**Fetch a different address:**

```tsx
const { account } = useAccount({
  address: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN",
})
```

---

### useSendPayment

Builds, signs, and submits a Stellar payment transaction using the connected wallet. Automatically rejects with a clear error if the wallet is disconnected or its network doesn't match `StellarProvider` (see [network mismatch protection](#network-mismatch-protection)).

#### Usage

```tsx
import { useSendPayment } from "use-stellar"

function MyComponent() {
  const {
    send, // (options: SendPaymentOptions) => Promise<SendPaymentResult>
    loading, // boolean — true while tx is being built/signed/submitted
    error, // StellarError | null
    result, // SendPaymentResult | null — the result of the last send
    reset, // () => void — clear error and result
  } = useSendPayment()
}
```

#### `SendPaymentOptions`

| Property | Type     | Required | Description                                       |
| -------- | -------- | -------- | ------------------------------------------------- |
| `to`     | `string` | Yes      | Destination Stellar address (must start with `G`) |
| `asset`  | `Asset`  | Yes      | Asset to send — `"XLM"` or `{ code, issuer }`     |
| `amount` | `string` | Yes      | Amount as a string, e.g. `"10"` or `"0.5"`        |
| `memo`   | `string` | No       | Optional text memo attached to the transaction    |

> **Why is `amount` a string?** JavaScript floating point arithmetic is imprecise. Using a string avoids rounding errors when working with financial values. Pass amounts as strings: `"10"` not `10`.

#### `SendPaymentResult`

```ts
interface SendPaymentResult {
  hash: string // transaction hash on Stellar
  status: TransactionStatus // "success" | "failed" | "pending" | "not_found"
}
```

`send()` both returns the result on success and throws a `StellarError` on failure — pick whichever pattern fits your code.

#### Examples

**Send XLM:**

```tsx
import { useSendPayment } from "use-stellar"

export function SendXlm() {
  const { send, loading, error, result } = useSendPayment()

  async function handleSend() {
    try {
      await send({
        to: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN",
        asset: "XLM",
        amount: "10",
      })
    } catch {
      // error is also available via the `error` field below
    }
  }

  return (
    <div>
      <button onClick={handleSend} disabled={loading}>
        {loading ? "Sending..." : "Send 10 XLM"}
      </button>
      {error && <p style={{ color: "red" }}>Error: {error.message}</p>}
      {result && <p style={{ color: "green" }}>Sent! Hash: {result.hash}</p>}
    </div>
  )
}
```

**Send USDC with a memo:**

```tsx
const { send } = useSendPayment()

await send({
  to: "G...",
  asset: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
  amount: "50",
  memo: "Invoice #42",
})
```

**Full send form:**

```tsx
import { useState } from "react"
import { useSendPayment, useWallet } from "use-stellar"

export function SendForm() {
  const { connected } = useWallet()
  const { send, loading, error, result, reset } = useSendPayment()

  const [to, setTo] = useState("")
  const [amount, setAmount] = useState("")

  // 1. Gate on wallet connection
  if (!connected) {
    return (
      <div style={{ padding: 24 }}>
        <h2>useSendPayment — README Example</h2>
        <p>Connect your wallet to try the payment flow.</p>
        <button onClick={() => connect("freighter")}>Connect Wallet</button>
      </div>
    )
  }

  // 2. Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    reset() // Clear previous error / result

    try {
      const outcome = await send({
        to,
        asset: "XLM", // Required — "XLM" or { code: "USDC", issuer: "G..." }
        amount, // Required — must be a string, e.g. "10"
        memo: "test payment", // Optional
      })
      console.log("Transaction hash:", outcome.hash)
    } catch (err) {
      // Error is also available via the `error` return value
      console.error("Payment failed:", err)
    }
  }

  return (
    <form
      onSubmit={async e => {
        e.preventDefault()
        reset()
        await send({ to, asset: "XLM", amount })
      }}
    >
      <input
        placeholder="Destination address (G...)"
        value={to}
        onChange={e => setTo(e.target.value)}
        required
      />
      <input
        type="number"
        placeholder="Amount"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        min="0"
        step="0.0000001"
        required
      />
      <button type="submit" disabled={loading}>
        {loading ? "Sending..." : "Send XLM"}
      </button>
      {error && <p style={{ color: "red" }}>{error.message}</p>}
      {result && <p style={{ color: "green" }}>Transaction confirmed: {result.hash}</p>}
    </form>
  )
}
```

---

### useTransaction

Fetches a transaction by its hash, with optional polling until it settles. Useful for checking the status of a transaction after submission.

#### Usage

```tsx
import { useTransaction } from "use-stellar"

function MyComponent() {
  const {
    transaction, // TransactionResult | null
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void
  } = useTransaction({ hash: "abc123...", watch: true })
}
```

#### Options

| Option  | Type             | Description                                                                                |
| ------- | ---------------- | ------------------------------------------------------------------------------------------ |
| `hash`  | `string \| null` | The transaction hash to look up. Pass `null` to skip fetching.                             |
| `watch` | `boolean`        | When `true`, polls every 3 seconds until the transaction reaches `"success"` or `"failed"` |

#### `TransactionResult`

```ts
interface TransactionResult {
  hash: string
  status: "pending" | "success" | "failed" | "not_found"
  ledger?: number
  createdAt?: string
  fee?: string
  envelope?: string
}
```

#### Examples

**Check a transaction after sending:**

```tsx
import { useState } from "react"
import { useSendPayment, useTransaction } from "use-stellar"

export function SendAndTrack() {
  const [hash, setHash] = useState<string | null>(null)
  const { send, loading: sending } = useSendPayment()
  const { transaction, loading: fetching } = useTransaction({ hash, watch: true })

  async function handleSend() {
    const result = await send({ to: "G...", asset: "XLM", amount: "1" })
    setHash(result.hash)
  }

  return (
    <div>
      <button onClick={handleSend} disabled={sending}>
        {sending ? "Sending..." : "Send 1 XLM"}
      </button>

      {hash && (
        <div>
          <p>Hash: {hash}</p>
          <p>Status: {fetching ? "checking..." : transaction?.status}</p>
          {transaction?.ledger && <p>Ledger: {transaction.ledger}</p>}
        </div>
      )}
    </div>
  )
}
```

---

### usePayments

Fetches the payment operation history for an account (payments, account creation, merges, path payments), normalized into one consistent shape, with cursor-based pagination.

#### Usage

```tsx
import { usePayments } from "use-stellar"

function MyComponent() {
  const {
    payments, // NormalizedPayment[]
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void
    fetchNext, // () => Promise<void>
    fetchPrev, // () => Promise<void>
    hasNext, // boolean
    hasPrev, // boolean
  } = usePayments()
}
```

#### Options

| Option    | Type              | Default                  | Description                                |
| --------- | ----------------- | ------------------------ | ------------------------------------------ |
| `address` | `string \| null`  | Connected wallet address | The account whose payment history to fetch |
| `limit`   | `number`          | `10`                     | Records per page                           |
| `order`   | `"asc" \| "desc"` | `"desc"`                 | Sort order                                 |
| `cursor`  | `string`          | —                        | Horizon paging token to start from         |

#### `NormalizedPayment` shape

```ts
interface NormalizedPayment {
  id: string
  txHash: string
  type: string // "payment" | "create_account" | "account_merge" | ...
  from: string
  to: string
  amount: string
  asset: Asset
  direction: "incoming" | "outgoing"
  createdAt: string
}
```

#### Example

```tsx
import { usePayments } from "use-stellar"

export function PaymentHistory() {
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

### useClaimableBalance

Fetches claimable balances available to a Stellar account — funds a sender has set aside for a claimant to accept explicitly.

#### Usage

```tsx
import { useClaimableBalance } from "use-stellar"

function MyComponent() {
  const {
    balances, // ClaimableBalance[]
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void
  } = useClaimableBalance()
}
```

#### Options

| Option    | Type             | Default                  | Description                                 |
| --------- | ---------------- | ------------------------ | ------------------------------------------- |
| `address` | `string \| null` | Connected wallet address | The account to check for claimable balances |

#### `ClaimableBalance` shape

```ts
interface ClaimableBalance {
  id: string
  asset: string
  amount: string
  claimants: { destination: string; predicate: object }[]
  sponsor?: string
}
```

#### Example

```tsx
import { useClaimableBalance } from "use-stellar"

export function ClaimableBalances() {
  const { balances, loading } = useClaimableBalance()

  if (loading) return <p>Loading...</p>
  if (!balances.length) return <p>No claimable balances.</p>

  return (
    <ul>
      {balances.map(b => (
        <li key={b.id}>
          {b.amount} {b.asset}
        </li>
      ))}
    </ul>
  )
}
```

---

### useNetwork

Returns the current network configuration. Useful for displaying the active network to users or conditionally rendering content based on which network is active.

#### Usage

```tsx
import { useNetwork } from "use-stellar"

function MyComponent() {
  const {
    network, // "testnet" | "mainnet"
    networkConfig, // { network, horizonUrl, sorobanUrl }
    isTestnet, // boolean shorthand
    isMainnet, // boolean shorthand
  } = useNetwork()
}
```

#### Examples

**Show a testnet warning banner:**

```tsx
import { useNetwork } from "use-stellar"

export function NetworkBanner() {
  const { isTestnet } = useNetwork()

  if (!isTestnet) return null

  return (
    <div style={{ background: "orange", padding: "8px", textAlign: "center" }}>
      You are on testnet. Tokens have no real value.
    </div>
  )
}
```

**Display the current Horizon URL:**

```tsx
const { networkConfig } = useNetwork()
console.log(networkConfig.horizonUrl) // "https://horizon-testnet.stellar.org"
```

---

### useAsset

Fetches metadata about a Stellar issued asset — total supply, number of trustlines, home domain, and authorization flags.

#### Usage

```tsx
import { useAsset } from "use-stellar"

function MyComponent() {
  const {
    asset, // AssetInfo | null
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void
  } = useAsset({ code: "USDC", issuer: "GA5Z..." })
}
```

#### Options

| Option      | Type      | Required | Description                                                                 |
| ----------- | --------- | -------- | --------------------------------------------------------------------------- |
| `code`      | `string`  | Yes      | The asset code, e.g. `"USDC"`                                               |
| `issuer`    | `string`  | Yes      | The issuer's Stellar address                                                |
| `autoFetch` | `boolean` | No       | Fetch automatically on mount / when `code`/`issuer` change (default `true`) |

#### `AssetInfo` shape

```ts
interface AssetInfo {
  code: string
  issuer: string
  supply: string
  homeDomain?: string
  numAccounts: number
  flags: {
    authRequired: boolean
    authRevocable: boolean
    authImmutable: boolean
  }
}
```

#### Example

```tsx
import { useAsset } from "use-stellar"

export function AssetDetails() {
  const { asset, loading, error } = useAsset({
    code: "USDC",
    issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  })

  if (loading) return <p>Loading asset info...</p>
  if (error) return <p>Error: {error.message}</p>
  if (!asset) return null

  return (
    <div>
      <p>Code: {asset.code}</p>
      <p>Home domain: {asset.homeDomain ?? "not set"}</p>
      <p>Total supply: {asset.supply}</p>
      <p>Trustlines: {asset.numAccounts}</p>
    </div>
  )
}
```

---

### useSorobanContract

Simulates a call to a deployed Soroban smart contract and returns its result. Runs automatically whenever `contractId`, `method`, or `args` change — there is no manual "call" trigger, use `refetch` to re-run with the same arguments.

> **Note:** This hook currently supports read-only simulation calls. Write calls (with signing) are not yet implemented — contributions welcome.

#### Usage

```tsx
import { useSorobanContract } from "use-stellar"

function MyComponent() {
  const {
    data, // unknown | null — the decoded return value from the contract
    loading, // boolean
    error, // StellarError | null
    refetch, // () => void — re-run the same call
  } = useSorobanContract({
    contractId: "CABC123...",
    method: "get_price",
    args: ["XLM"],
  })
}
```

#### Options

| Property     | Type        | Required | Description                                                                                                                                                    |
| ------------ | ----------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contractId` | `string`    | Yes      | The deployed contract address (starts with `C`)                                                                                                                |
| `method`     | `string`    | Yes      | The contract function name to call                                                                                                                             |
| `args`       | `unknown[]` | No       | Arguments to pass to the function — strings, booleans, and integer numbers are converted automatically; pass an `xdr.ScVal` directly for anything more complex |

#### Example

```tsx
import { useSorobanContract } from "use-stellar"

export function ContractReader({ contractId }: { contractId: string }) {
  const { data, loading, error } = useSorobanContract({
    contractId,
    method: "get_price",
    args: ["XLM"],
  })

  if (loading) return <p>Reading contract...</p>
  if (error) return <p style={{ color: "red" }}>{error.message}</p>

  return <pre>{JSON.stringify(data, null, 2)}</pre>
}
```

---

### Additional hooks

The hooks above are documented in full because they cover most applications.
The following are exported and supported too; each mirrors the same
`{ data, loading, error, refetch }` shape and goes through the same cache.

#### useAccountExists

Answers whether an account is funded on the network. An unfunded account is a
404 from Horizon, which is a normal answer here rather than an error — so this
returns a boolean instead of throwing.

```tsx
const { exists, loading } = useAccountExists({ address })
if (!loading && !exists) return <p>This account is not funded yet.</p>
```

#### useAddTrustline

Opens a trustline so an account can hold an issued asset. Builds, signs, and
submits, like `useSendPayment`.

```tsx
const { addTrustline, loading, error } = useAddTrustline()

await addTrustline({ asset: { code: "USDC", issuer: USDC_ISSUER } })
await addTrustline({ asset, limit: "1000" }) // cap the trustline
```

#### usePaymentPaths

Quotes a conversion before you commit to it. Discovers the routes Horizon can
find between two assets and computes each route's rate. Use `strictSend` when
you know what you are spending, `strictReceive` when you know what the recipient
must receive.

```tsx
const { paths, lastUpdated, error } = usePaymentPaths({
  mode: "strictSend",
  sourceAsset: "XLM",
  sourceAmount: "100",
  destinationAsset: { code: "USDC", issuer: USDC_ISSUER },
})

// Best rate first. An empty `path` on a route means a direct market exists.
const best = paths[0]
```

Rates are computed as decimal strings, never through floating-point
arithmetic — a float would quietly round amounts Stellar represents exactly.

#### usePathPayment

Executes the conversion `usePaymentPaths` quoted. This is Stellar's built-in
swap. A slippage bound is **required**: `destMin` for `strictSend`, `sendMax`
for `strictReceive`. Omitting it is a validation error rather than an unbounded
trade.

```tsx
const { pathPayment, result, error } = usePathPayment()

await pathPayment({
  mode: "strictSend",
  destination,
  sendAsset: "XLM",
  sendAmount: "100",
  destAsset: { code: "USDC", issuer: USDC_ISSUER },
  destMin: "24.75", // refuse the trade below this
  path: best.path,
})
```

#### usePaymentHistory

Payment history with filtering pushed to Horizon rather than applied after the
fact, so a filtered page is a full page.

```tsx
const { payments, hasNext, loadMore } = usePaymentHistory({
  address,
  asset: { code: "USDC", issuer: USDC_ISSUER },
  direction: "received",
})
```

#### useTransactionHistory

Paginated transaction history for an account, cursor-based.

```tsx
const { transactions, hasNext, loadMore, loading } = useTransactionHistory({
  address,
  limit: 20,
})
```

#### useTrades

Trade history, either for an account or for an asset pair.

```tsx
const { trades } = useTrades({ address })
const { trades: market } = useTrades({
  baseAsset: "XLM",
  counterAsset: { code: "USDC", issuer: USDC_ISSUER },
})
```

#### useTradeAggregations

OHLCV buckets for a market, for price charts. Prices stay strings.

```tsx
const { data: candles } = useTradeAggregations({
  baseAsset: "XLM",
  counterAsset: { code: "USDC", issuer: USDC_ISSUER },
  resolution: 3600,
  start: Date.now() - 24 * 60 * 60 * 1000,
  end: Date.now(),
})
```

#### useToken

A SEP-41 token's balance, raw and formatted, and its name, symbol and decimals, with `transfer`, `approve` and `allowance`.

```tsx
const { balance, metadata, transfer } = useToken({ contractId: "C..." })
await transfer("G...", "1.5")
```

#### useContractEvents

Reads events emitted by a deployed Soroban contract.

```tsx
const { events, loading, error } = useContractEvents({
  contractId: "C...",
  startLedger: 1_000_000,
})
```

#### useAnchor

Resolves an anchor's `stellar.toml` (SEP-1) from its home domain and maps the
fields you actually need — signing key, auth and transfer endpoints, and the
currencies it issues.

```tsx
const { anchor, loading, error } = useAnchor({ homeDomain: "testanchor.stellar.org" })

anchor?.webAuthEndpoint // SEP-10
anchor?.currencies // issued assets
```

Pass `autoFetch: false` to resolve on demand via `refetch()` instead of on
mount.

#### useFederationLookup

Resolves a federated address (`name*domain.com`) to an account ID, plus any memo
the recipient requires. Attach that memo to the payment — for a custodial
recipient it is what identifies the account.

```tsx
const { record, loading, error } = useFederationLookup({ address: "alice*example.com" })

record?.accountId // "G..."
record?.memo // attach to the payment when present
record?.memoType
```

#### useStreamPayments

Live-tails an account's payments over Horizon's Server-Sent Events, so a UI can
answer "did the money arrive yet?" within a ledger close instead of polling.
Reconnects with backoff and resumes from the last payment seen.

```tsx
const { payments, connected, error, reconnect, clear } = useStreamPayments({
  address, // defaults to the connected wallet
  cursor: "now", // only payments from now on; pass a paging token to resume
  bufferSize: 50, // newest first, capped
})
```

#### useCreateAccount

Funds a brand-new account. A plain payment to an address that does not exist
yet fails; this sends the `createAccount` operation instead.

```tsx
const { createAccount, loading, error } = useCreateAccount()

const { hash } = await createAccount({ destination, startingBalance: "2" })
```

#### useFeeStats

Current network fee conditions, for choosing a fee before you submit.

```tsx
const { baseFee, isSurging, suggested, percentiles } = useFeeStats({ watch: true })

suggested() // a max bid in stroops that should clear under current load
```

#### useOrderbook

Bids and asks for an asset pair on the Stellar DEX, with the spread and mid
price computed for you.

```tsx
const { bids, asks, spread, midPrice } = useOrderbook({
  selling: "XLM",
  buying: { code: "USDC", issuer: USDC_ISSUER },
  watch: true,
})
```

#### useOffers

An account's open DEX offers, paginated.

```tsx
const { offers, hasNext, fetchNext } = useOffers({ address, limit: 10 })
```

#### useManageOffer

Creates, updates, and cancels DEX offers. Stellar has no "delete offer"
operation — cancelling is an update to amount `0` — so `cancelOffer` does that
for you.

```tsx
const { createOffer, updateOffer, cancelOffer } = useManageOffer()

await createOffer({
  selling: "XLM",
  buying: { code: "USDC", issuer: USDC_ISSUER },
  amount: "100.5",
  price: "0.25",
  side: "sell",
})
```

#### useSorobanWrite

Invokes a state-changing Soroban contract method: simulates, signs, submits,
and waits for the result. (`useSorobanContract` is the read-only counterpart.)

```tsx
const { invoke, loading, error } = useSorobanWrite<number>()

const { hash, result } = await invoke({
  contractId: "C...",
  method: "increment",
  args: [xdr.ScVal.scvU32(1)],
})
```

#### useSep10Auth

Authenticates the connected account with an anchor (SEP-10) and returns the
JWT the anchor's other endpoints expect.

```tsx
const { authenticate, logout, token, authenticated } = useSep10Auth({
  homeDomain: "testanchor.stellar.org",
})
```

---

## Next.js App Router (SSR)

The main entry, `use-stellar`, is a **client library**. Its hooks and provider use client-only React APIs (`createContext`, `useState`), so the published entry begins with a `"use client"` directive. That directive is included for you — you do **not** need to add it yourself — and it means the hooks must be used from a client boundary: a module that carries `"use client"`, or a component rendered inside one.

Render `StellarProvider` and call hooks such as `useWallet` and `useSendPayment` from the client side:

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

### Server Components, route handlers, and non-React code: `use-stellar/core`

Everything that does not need React is also published from a second entry,
`use-stellar/core`. It imports no React and carries no `"use client"` directive,
so it can be called from a Server Component, a route handler, a script, or
another framework.

```tsx
// app/account/[address]/page.tsx — a Server Component
import { fetchAccount, getNetworkConfig } from "use-stellar/core"

export default async function AccountPage({ params }: { params: { address: string } }) {
  const account = await fetchAccount(getNetworkConfig("testnet"), { address: params.address })

  return <pre>{JSON.stringify(account.balances, null, 2)}</pre>
}
```

It exposes the same fetchers the hooks use (`fetchAccount`, `fetchAccountExists`,
`fetchAsset`, `fetchClaimableBalance`, `fetchTransaction`,
`fetchFederationLookup`), the cache primitives (`QueryStore`,
`createQueryObserver`), the typed errors, and the address and asset utilities.
Failures are thrown as the same `StellarError` the hooks report.

---

## TypeScript

`use-stellar` is written in TypeScript and ships with full type definitions. No additional `@types` package is needed.

### Importing types

```ts
import type {
  StellarNetwork, // "testnet" | "mainnet"
  NetworkConfig, // { network, horizonUrl, sorobanUrl }
  WalletType, // "freighter" | "lobstr" | "albedo" | "rabet"
  WalletState, // { connected, address, network, wallet, walletName, connecting, error, walletNetwork }
  Asset, // "XLM" | { code: string, issuer: string }
  NativeAsset, // "XLM"
  IssuedAsset, // { code: string, issuer: string }
  Balance, // { asset, balance, limit?, liquidityPoolId? }
  AccountInfo, // full account shape
  TransactionResult, // { hash, status, ledger?, createdAt?, fee?, envelope? }
  TransactionStatus, // "pending" | "success" | "failed" | "not_found"
  SendPaymentOptions, // { to, asset, amount, memo? }
  SendPaymentResult, // { hash, status }
  NormalizedPayment, // { id, txHash, type, from, to, amount, asset, direction, createdAt }
  ClaimableBalance, // { id, asset, amount, claimants, sponsor? }
  ContractCallOptions, // { contractId, method, args? }
  StellarError, // Error subclass with `code` and `message`
  StellarErrorCode, // union of every STELLAR_ERROR_CODES value
} from "use-stellar"
```

### Working with `Asset`

The `Asset` type is a discriminated union. When working with it you can check whether it is native or issued:

```ts
import type { Asset, NativeAsset, IssuedAsset } from "use-stellar"

function getAssetCode(asset: Asset): string {
  if (asset === "XLM") {
    return "XLM" // NativeAsset
  }
  return (asset as IssuedAsset).code // IssuedAsset
}
```

---

## Network configuration

### Switching between testnet and mainnet

Pass the `network` prop to `StellarProvider`:

```tsx
// testnet (development)
<StellarProvider network="testnet">
  <App />
</StellarProvider>

// mainnet (production)
<StellarProvider network="mainnet">
  <App />
</StellarProvider>
```

### Custom endpoints

By default, `StellarProvider` uses the public SDF endpoints. For production apps that need private infrastructure, rate-limit avoidance, or a custom RPC node, pass a `networkConfig` override:

```tsx
import { StellarProvider } from "use-stellar"

// Custom mainnet node
;<StellarProvider
  network="mainnet"
  networkConfig={{
    horizonUrl: "https://horizon.my-node.com",
    sorobanUrl: "https://rpc.my-node.com",
  }}
>
  <App />
</StellarProvider>
```

Both `horizonUrl` and `sorobanUrl` are required when `networkConfig` is provided. Omitting either will throw a descriptive error at startup:

```
use-stellar: Invalid networkConfig — `horizonUrl` is required when providing
a custom networkConfig. Example: { horizonUrl: "https://...", sorobanUrl: "..." }
```

Custom endpoints also work with `"testnet"`, which is useful for private test networks or local Stellar nodes:

```tsx
<StellarProvider
  network="testnet"
  networkConfig={{
    horizonUrl: "http://localhost:8000",
    sorobanUrl: "http://localhost:8001",
  }}
>
  <App />
</StellarProvider>
```

### Reading network config in a hook

All hooks read the effective network config from `StellarProvider` automatically — including any custom URLs. You can also access it directly:

```tsx
import { useNetwork } from "use-stellar"

const { network, networkConfig, isTestnet, isMainnet } = useNetwork()

// networkConfig.horizonUrl   — effective Horizon REST API endpoint
// networkConfig.sorobanUrl   — effective Soroban RPC endpoint
// networkConfig.network      — "testnet" | "mainnet"
// isTestnet                  — boolean shorthand
// isMainnet                  — boolean shorthand
```

### Default endpoints

| Network | Horizon URL                           | Soroban RPC URL                       |
| ------- | ------------------------------------- | ------------------------------------- |
| testnet | `https://horizon-testnet.stellar.org` | `https://soroban-testnet.stellar.org` |
| mainnet | `https://horizon.stellar.org`         | none (set `networkConfig.sorobanUrl`) |

---

## Error handling & troubleshooting

Every hook exposes `error` as a typed `StellarError | null`, never a raw string. `StellarError` is a real `Error` subclass with two extra fields:

- **`code`** — a stable, machine-readable `StellarErrorCode` you can branch on.
- **`message`** — a human-readable string you can render directly.

```tsx
const { data, loading, error, refetch } = useBalance()

if (loading) return <p>Loading...</p>
if (error) {
  return (
    <p>
      {error.message} — <button onClick={refetch}>Retry</button>
    </p>
  )
}
```

Branch on the stable `code` when you need different behavior per failure type:

```tsx
if (error?.code === "NO_TRUSTLINE") {
  // prompt the user to add a trustline
}
```

### Error codes

| Code                        | Meaning                                                                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WALLET_NOT_INSTALLED`      | The selected wallet extension isn't installed or detected                                                                                                  |
| `WALLET_NOT_CONNECTED`      | An action required a connected wallet but none was connected                                                                                               |
| `WALLET_REQUEST_REJECTED`   | The user rejected the request in their wallet                                                                                                              |
| `WRONG_NETWORK`             | The wallet is connected to a different network than expected                                                                                               |
| `ACCOUNT_NOT_FOUND`         | The requested account or resource doesn't exist on the ledger (404)                                                                                        |
| `INSUFFICIENT_BALANCE`      | The source account lacks the funds to complete the operation                                                                                               |
| `NO_TRUSTLINE`              | The destination doesn't hold a trustline for the asset                                                                                                     |
| `TRANSACTION_FAILED`        | The transaction was submitted but failed on the network                                                                                                    |
| `RATE_LIMITED`              | Horizon rate-limited the request (429)                                                                                                                     |
| `VALIDATION_ERROR`          | Caller-supplied input was invalid, or the environment was unsupported (e.g. calling a browser-only hook during SSR)                                        |
| `NETWORK_ERROR`             | A transport-level failure — offline, DNS, timeout, CORS                                                                                                    |
| `WALLET_UNSUPPORTED`        | No adapter is registered for the wallet type, or the wallet is not supported yet                                                                           |
| `SIGNING_FAILED`            | The wallet could not sign the transaction                                                                                                                  |
| `DESTINATION_NOT_FOUND`     | The destination account does not exist; create and fund it first (see `useCreateAccount`)                                                                  |
| `MEMO_REQUIRED`             | The destination account requires a memo                                                                                                                    |
| `INVALID_MEMO`              | The memo's type, length or format is invalid                                                                                                               |
| `TRUSTLINE_LIMIT_EXCEEDED`  | The recipient has reached their trust limit for the asset                                                                                                  |
| `LOW_RESERVE`               | Not enough XLM reserve to add another offer or trustline                                                                                                   |
| `SEQUENCE_MISMATCH`         | The transaction's sequence number was out of date; rebuild and retry                                                                                       |
| `FEE_TOO_LOW`               | The fee was too low for current network load; retry with a higher fee                                                                                      |
| `TX_TIMEOUT`                | Horizon timed out before confirming inclusion. The transaction **may still have succeeded** — poll its hash with `useTransaction` rather than resubmitting |
| `ASSET_NOT_FOUND`           | The requested asset does not exist on the ledger                                                                                                           |
| `ALREADY_FUNDED`            | Friendbot was asked to fund an account that already exists                                                                                                 |
| `SIMULATION_FAILED`         | A Soroban transaction could not be simulated                                                                                                               |
| `RESTORE_PREAMBLE_REQUIRED` | Contract state is archived; submit a RestoreFootprint transaction first                                                                                    |
| `LEDGER_OUT_OF_RETENTION`   | The requested start ledger is older than the RPC server retains                                                                                            |
| `SEP10_VALIDATION_FAILED`   | An anchor's SEP-10 challenge was malformed or failed validation                                                                                            |
| `UNKNOWN`                   | Anything that couldn't be confidently classified                                                                                                           |

### Advanced: normalizing errors yourself

The helpers used internally are also exported, for advanced use (e.g. wrapping your own Horizon calls):

```ts
import { toStellarError, createStellarError, isStellarError } from "use-stellar"

const stellarError = toStellarError(unknownThrownValue) // → StellarError
throw createStellarError("WALLET_NOT_CONNECTED") // build one directly
isStellarError(err) // type guard
```

### Common issues

| Error / Issue                                                           | Probable cause                                                                    | Solution                                                                                                                                                                               |
| :---------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Freighter wallet not found. Install...`                                | The Freighter browser extension is missing or disabled.                           | Install it from [freighter.app](https://www.freighter.app) and ensure it's active.                                                                                                     |
| `Wrong network. Switch Freighter to...` / `isNetworkMismatch` is `true` | Freighter is set to a different network than `StellarProvider`.                   | Open Freighter → **Preferences** → **Active Network**, and select the network configured in `StellarProvider`.                                                                         |
| `Failed to fetch balance` / `ACCOUNT_NOT_FOUND`                         | The address hasn't been funded yet and doesn't exist on the ledger.               | Use the [Stellar Lab Friendbot](https://laboratory.stellar.org/#friendbot) to fund a testnet address first.                                                                            |
| `Transaction failed` during `send()`                                    | Insufficient balance, invalid destination, missing trustline, or network timeout. | Ensure the sender has enough XLM to cover the amount plus the base fee, confirm the destination is valid on the active network, and check the console for the transaction's error XDR. |

---

## Supported wallets

| Wallet                             | Status                | Notes                                                                                                                                 |
| ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [Freighter](https://freighter.app) | ✅ Supported          | The default: `connect()`. Needs `@stellar/freighter-api` and the browser extension.                                                   |
| [Albedo](https://albedo.link)      | ✅ Supported          | `connect("albedo")`. Needs `@albedo-link/intent`. Web-based, no extension.                                                            |
| WalletConnect                      | ✅ Supported (opt-in) | Register the adapter first — see below. Needs `@walletconnect/sign-client`.                                                           |
| [xBull](https://xbull.app)         | ✅ Supported          | `connect("xbull")`. Needs `@creit.tech/xbull-wallet-connect`. Extension or web app.                                                   |
| [Rabet](https://rabet.io)          | ✅ Supported          | `connect("rabet")`. Needs the Rabet browser extension, nothing to install in your app.                                                |
| [HOT Wallet](https://hot-labs.org) | ✅ Supported          | `connect("hot")`. Needs `@hot-wallet/sdk`.                                                                                            |
| [Trezor](https://trezor.io)        | ✅ Supported          | `connect("trezor")`. Needs `@trezor/connect` 9 or 10 and a one-time `configureTrezorAdapter` call — see below.                        |
| [LOBSTR](https://lobstr.co)        | ✅ Supported (opt-in) | `connect("lobstr")` through WalletConnect. Needs a WalletConnect project ID and `@walletconnect/sign-client` — see [LOBSTR](#lobstr). |

### Trezor

Trezor Connect identifies the app that uses it, so configure it once before connecting:

```ts
import { configureTrezorAdapter } from "use-stellar"

configureTrezorAdapter({
  email: "dev@myapp.example",
  appUrl: "https://myapp.example",
  appName: "My App", // shown in Trezor Suite; defaults to appUrl's host name
})

// later, from useWallet():
await connect("trezor")
```

The device shows the address for confirmation on connect and asks for approval on every signature. Give hardware signing time with the provider's `transactionTimeout` (for example `120`).

### LOBSTR

LOBSTR connects through WalletConnect, so it needs a project ID. Without one, `connect("lobstr")` fails with a `wallet_unavailable` error that says how to configure it (it no longer fails as unsupported).

1. Create a project ID at [WalletConnect Cloud](https://cloud.reown.com).
2. Install the WalletConnect client: `npm install @walletconnect/sign-client`.
3. Configure LOBSTR once at startup, before the first connect:

```tsx
import { configureLobstrAdapter, useWallet } from "use-stellar"

configureLobstrAdapter({
  projectId: "YOUR_PROJECT_ID",
  metadata: {
    name: "My app",
    description: "What my app does",
    url: "https://myapp.example",
    icons: ["https://myapp.example/icon.png"],
  },
  onDisplayUri: uri => showQrCode(uri), // web: render the pairing URI as a QR code
})

// then, anywhere under <StellarProvider>:
const { connect } = useWallet()
await connect("lobstr")
```

On the web the user scans the QR code with LOBSTR. On React Native, call `configureReactNativeLobstrAdapter` from `@use-stellar/react-native` instead (same options, and it needs `@walletconnect/react-native-compat`): it opens the LOBSTR app directly with its WalletConnect deep link (`lobstr://wc?uri=...`), and still passes the pairing URI to `onDisplayUri` when LOBSTR is not installed. Pass `openWallet` to open a different link.

LOBSTR is a preset over the WalletConnect adapter, so sessions are reused, restored by [`autoConnect`](#restoring-a-wallet-session), and ended from either side exactly as described for WalletConnect below.

### WalletConnect

WalletConnect needs a project ID from [WalletConnect Cloud](https://cloud.walletconnect.com) and somewhere to show the pairing URI, so it is created and registered by your app rather than built in:

```tsx
import { createWalletConnectAdapter, registerWalletAdapter, useWallet } from "use-stellar"

registerWalletAdapter(
  createWalletConnectAdapter({
    projectId: "YOUR_PROJECT_ID",
    metadata: {
      name: "My app",
      description: "What my app does",
      url: "https://myapp.example",
      icons: ["https://myapp.example/icon.png"],
    },
    onDisplayUri: uri => showQrCode(uri), // render it as a QR code or deep link
  })
)

// then, anywhere under <StellarProvider>:
const { connect } = useWallet()
await connect("walletconnect")
```

An approved session is reused on the next `connect()` rather than paired again, so it works with [`autoConnect`](#restoring-a-wallet-session). `disconnect()` closes the session with the wallet, and a session ended from the wallet side disconnects the app.

### Bringing your own wallet

Any wallet can be plugged in without a change to this package. Implement the `WalletAdapter` contract and register it under your own type:

```ts
import { registerWalletAdapter, type WalletAdapter } from "use-stellar"

const myWallet: WalletAdapter = {
  metadata: { type: "my-wallet", name: "My Wallet", supported: true },
  isAvailable: async () => true,
  connect: async network => ({ address, wallet: "my-wallet", network, networkPassphrase }),
  getNetworkDetails: async network => ({ network, networkPassphrase }),
  signTransaction: async (xdr, { networkPassphrase }) => signedXdr,
}

registerWalletAdapter(myWallet)
await connect("my-wallet")
```

Optional members let an adapter do more: `disconnect`, `canAutoConnect(network)` (whether a silent reconnect to that network is possible — used by session restore), `resolveNetwork` (network-mismatch detection) and `subscribe` (account and network changes made inside the wallet).

Contributions for new wallet integrations are welcome — see [CONTRIBUTING.md](https://github.com/RaceeyXo/use-stellar/blob/main/CONTRIBUTING.md).

---

## Contributing

`use-stellar` is open source and welcomes contributions. Every hook is a self-contained TypeScript file — you do not need Rust or blockchain expertise to contribute.

See [CONTRIBUTING.md](https://github.com/RaceeyXo/use-stellar/blob/main/CONTRIBUTING.md) for setup instructions and a guide to adding new hooks and wallet integrations.

```bash
git clone https://github.com/RaceeyXo/use-stellar
cd use-stellar
pnpm install
pnpm --filter use-stellar build
pnpm --filter @use-stellar/demo dev
```

---

## License

[Apache-2.0](https://github.com/RaceeyXo/use-stellar/blob/main/LICENSE)
