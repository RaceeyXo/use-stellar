# useFriendbot

Funds a testnet account with free test XLM from Friendbot.

A new Stellar address does not exist on the network until it holds some XLM. On testnet, Friendbot is a free service that creates the account and sends it 10,000 test XLM. It has no value, and it never works on mainnet.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useFriendbot } from "use-stellar"
```

## Basic usage

This component funds the connected wallet on testnet.

```tsx
import { useFriendbot } from "use-stellar"

function FundMe() {
  const { fund, loading, error, funded } = useFriendbot()

  return (
    <div>
      <button disabled={loading} onClick={() => fund().catch(() => {})}>
        {loading ? "Funding..." : "Get test XLM"}
      </button>
      {funded && <p>Your account is funded.</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## Parameters

`useFriendbot()` takes no parameters. Its `fund` function takes one optional argument:

| Parameter | Type     | Required | Default                  | Description                                                          |
| --------- | -------- | -------- | ------------------------ | -------------------------------------------------------------------- |
| `address` | `string` | No       | Connected wallet address | The public key to fund. It must be a valid key that starts with `G`. |

## Return values

| Property  | Type                                  | Description                                                                                   |
| --------- | ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `fund`    | `(address?: string) => Promise<void>` | Asks Friendbot to fund `address`, or the connected wallet. Rejects with the error on failure. |
| `loading` | `boolean`                             | `true` while the Friendbot request is in flight.                                              |
| `error`   | `StellarError \| null`                | The error from the last `fund` call, otherwise `null`.                                        |
| `funded`  | `boolean`                             | `true` after the last `fund` call succeeded. Resets to `false` when you call `fund` again.    |

`fund` sets `error` and also rejects with the same error. Catch it, or your app logs an unhandled promise rejection.

## Examples

### Example 1 — funding the connected wallet

Connect a wallet first, then fund it.

```tsx
import { useFriendbot, useWallet } from "use-stellar"

function FundWallet() {
  const { connected, connect, address } = useWallet()
  const { fund, loading, funded } = useFriendbot()

  if (!connected) return <button onClick={() => connect("freighter")}>Connect wallet</button>

  return (
    <div>
      <p>Wallet: {address}</p>
      <button disabled={loading} onClick={() => fund().catch(() => {})}>
        {loading ? "Funding..." : "Fund this wallet"}
      </button>
      {funded && <p>Funded with test XLM.</p>}
    </div>
  )
}
```

### Example 2 — funding another address

Pass an address to fund an account the wallet does not own, such as one you just generated.

```tsx
import { useState } from "react"
import { useFriendbot } from "use-stellar"

function FundAnyAddress() {
  const [address, setAddress] = useState("")
  const { fund, loading, funded, error } = useFriendbot()

  return (
    <div>
      <input
        value={address}
        onChange={event => setAddress(event.target.value)}
        placeholder="G..."
      />
      <button disabled={loading || !address} onClick={() => fund(address.trim()).catch(() => {})}>
        Fund
      </button>
      {funded && <p>{address} is funded.</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

### Example 3 — an account that is already funded

Friendbot funds each account only once. Treat `ALREADY_FUNDED` as good news: the account exists.

```tsx
import { useFriendbot } from "use-stellar"
import type { StellarError } from "use-stellar"

function EnsureFunded() {
  const { fund, loading } = useFriendbot()

  const ensure = async () => {
    try {
      await fund()
      console.log("Account created and funded.")
    } catch (caught) {
      const error = caught as StellarError
      if (error.code === "ALREADY_FUNDED") {
        console.log("Account already exists. Nothing to do.")
        return
      }
      console.error(error.message)
    }
  }

  return (
    <button disabled={loading} onClick={ensure}>
      Make sure my account exists
    </button>
  )
}
```

### Example 4 — handling errors, including mainnet

The hook refuses to run on mainnet. Hide the button there, and show every other error.

```tsx
import { useFriendbot, useNetwork } from "use-stellar"

function FundButton() {
  const { network } = useNetwork()
  const { fund, loading, error } = useFriendbot()

  if (network === "mainnet") return <p>Friendbot only works on test networks.</p>

  return (
    <div>
      <button disabled={loading} onClick={() => fund().catch(() => {})}>
        Get test XLM
      </button>
      {error?.code === "WALLET_NOT_CONNECTED" && <p>Connect a wallet, or enter an address.</p>}
      {error && error.code !== "WALLET_NOT_CONNECTED" && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts
import type { StellarError } from "use-stellar"

interface UseFriendbotReturn {
  fund: (address?: string) => Promise<void>
  loading: boolean
  error: StellarError | null
  funded: boolean
}
```

## Common errors

| Error code             | Message                                                                              | Cause                                                                        | Fix                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `VALIDATION_ERROR`     | `"Friendbot is not available on mainnet."`                                           | The provider is on mainnet, or a custom network uses the mainnet passphrase. | Use `network="testnet"` on `StellarProvider`. Real XLM must be bought.         |
| `WALLET_NOT_CONNECTED` | `"No address provided and wallet is not connected."`                                 | `fund()` ran with no argument and no connected wallet.                       | Connect a wallet with `useWallet`, or pass an address.                         |
| `VALIDATION_ERROR`     | `"Invalid destination address. Must be a valid Ed25519 public key (starts with G)."` | The address is mistyped, or it is a secret key or a contract ID.             | Pass the public key, the one that starts with `G`.                             |
| `VALIDATION_ERROR`     | `"Friendbot is not configured for the custom network. ..."`                          | A custom network has no `friendbotUrl`.                                      | Set `networkConfig.friendbotUrl`, such as `"http://localhost:8000/friendbot"`. |
| `ALREADY_FUNDED`       | `"Account already exists and is funded."`                                            | Friendbot has funded this account before.                                    | Nothing to fix. The account exists and can be used.                            |
| `NETWORK_ERROR`        | `"Friendbot failed with status ..."`                                                 | Friendbot is down, or rate-limited you, or you are offline.                  | Wait a minute and try again.                                                   |

## Notes

- Friendbot is configured for testnet and futurenet out of the box. For a local network such as `stellar/quickstart`, set `networkConfig.friendbotUrl` yourself.
- The mainnet check looks at the network passphrase as well as the name. A custom network that points at the public network is refused too.
- After a successful call, the funded account's cached data is marked stale. A mounted `useAccount` or `useBalance` for that address reloads.
- Testnet is reset from time to time. After a reset, every account is gone, and Friendbot can fund it again.
- `funded` and `error` describe only the last call. `fund` clears both when it starts.
- Every example on this page uses testnet.

## Related hooks

- [`useWallet`](./use-wallet.md) — connect the wallet that `fund()` funds by default.
- [`useAccountExists`](./use-account-exists.md) — check whether an address needs funding first.
- [`useCreateAccount`](./use-create-account.md) — create an account with your own XLM, on any network.
- [`useBalance`](./use-balance.md) — show the new balance after funding.
- [`useFriendbot` for Vue](../vue/use-friend-bot.md) — the same hook as a Vue composable.
