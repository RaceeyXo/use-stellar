# useAvailableWallets

Lists the wallets the user can connect on this device, with the status of each one.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

Install the package of each wallet you want to offer, such as `@stellar/freighter-api` for Freighter. A wallet whose package is missing is listed as `"unavailable"`.

## Import

```ts
import { useAvailableWallets } from "use-stellar"
```

## Basic usage

A wallet picker: one button per wallet, enabled when the wallet can be used.

```tsx
import { useAvailableWallets, useWallet } from "use-stellar"

export function WalletPicker() {
  const { wallets, checking } = useAvailableWallets()
  const { connect, connecting } = useWallet()

  return (
    <div>
      {checking && <p>Looking for wallets...</p>}
      {wallets.map(wallet => (
        <button
          key={wallet.type}
          disabled={wallet.status !== "available" || connecting}
          onClick={() => void connect(wallet.type)}
        >
          {wallet.name}
          {wallet.status === "checking" && " (checking)"}
          {wallet.status === "unavailable" && " (not installed)"}
        </button>
      ))}
    </div>
  )
}
```

## Parameters

| Parameter | Type     | Required | Default | Description                                                             |
| --------- | -------- | -------- | ------- | ----------------------------------------------------------------------- |
| `timeout` | `number` | No       | `3000`  | Milliseconds each wallet has to answer before it counts as unavailable. |

## Return values

| Property   | Type                | Description                                                                      |
| ---------- | ------------------- | -------------------------------------------------------------------------------- |
| `wallets`  | `AvailableWallet[]` | Each wallet for this platform: `type`, `name` and `status`. Empty on the server. |
| `checking` | `boolean`           | `true` while any wallet is still being checked.                                  |
| `refresh`  | `() => void`        | Checks every wallet again.                                                       |

`status` is `"checking"`, `"available"` or `"unavailable"`.

## Examples

### Example 1 — only the wallets that work

```tsx
import { useAvailableWallets, useWallet } from "use-stellar"

export function ConnectButtons() {
  const { wallets } = useAvailableWallets()
  const { connect } = useWallet()
  const ready = wallets.filter(wallet => wallet.status === "available")

  if (ready.length === 0) return <p>Install a Stellar wallet such as Freighter to continue.</p>

  return (
    <div>
      {ready.map(wallet => (
        <button key={wallet.type} onClick={() => void connect(wallet.type)}>
          Connect {wallet.name}
        </button>
      ))}
    </div>
  )
}
```

### Example 2 — a shorter time limit and a manual refresh

The list is checked again when the window gets focus, for example after the user installs an extension in another tab. Call `refresh()` to check again at any other time.

```tsx
import { useAvailableWallets } from "use-stellar"

export function WalletList() {
  const { wallets, checking, refresh } = useAvailableWallets({ timeout: 1500 })

  return (
    <div>
      <ul>
        {wallets.map(wallet => (
          <li key={wallet.type}>
            {wallet.name}: {wallet.status}
          </li>
        ))}
      </ul>
      <button onClick={refresh} disabled={checking}>
        I installed a wallet
      </button>
    </div>
  )
}
```

### Example 3 — server rendering

Nothing is checked on the server, and `wallets` is empty on the server and on the first client render. Show a placeholder while the list is empty, and the markup always matches.

```tsx
import { useAvailableWallets } from "use-stellar"

export function SsrSafePicker() {
  const { wallets } = useAvailableWallets()

  if (wallets.length === 0) return <p>Loading wallets...</p>

  return (
    <ul>
      {wallets.map(wallet => (
        <li key={wallet.type}>{wallet.name}</li>
      ))}
    </ul>
  )
}
```

## TypeScript

```ts
interface UseAvailableWalletsReturn {
  wallets: AvailableWallet[]
  checking: boolean
  refresh: () => void
}

interface AvailableWallet {
  type: WalletType
  name: string
  status: "checking" | "available" | "unavailable"
}
```

## Common errors

This hook never throws and never sets an error. A wallet that fails is shown as `"unavailable"`:

| What you see                                  | Cause                                                                                        | Fix                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Freighter is `"unavailable"`                  | `@stellar/freighter-api` is not installed, or the extension is not.                          | Install both, then focus the window or call `refresh()`. |
| A wallet stays `"checking"` for a few seconds | It has not answered yet.                                                                     | It becomes `"unavailable"` after `timeout`.              |
| A wallet you registered is missing            | Its `metadata.platforms` does not include this platform, or `metadata.supported` is `false`. | Check the adapter's metadata.                            |

## Notes

- Every wallet is checked at the same time. One that throws or never answers does not delay the others.
- Wallets that do not support the current platform (web or native) are left out.
- A refresh keeps the last known status while it checks again, so the list does not flicker.
- Adapters registered with `registerWalletAdapter()` are listed too.

## Related hooks

- [`useWallet`](./use-wallet.md) — connect the wallet the user picked.
- [Connecting Wallets](../guides/wallets.md) — the wallets use-stellar supports.
