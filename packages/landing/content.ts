// packages/landing/content.ts
// Landing page copy and runnable TypeScript snippets.
// Every example and error code here is checked against packages/core/src.

import type { StellarErrorCode } from "../core/src/errors/codes"
import { WALLET_NOT_INSTALLED } from "../core/src/errors/codes"

// ── Wallet list ──────────────────────────────────────────────────────────────
// Supported wallets. LOBSTR is now supported too, so the list — and any copy
// derived from it — must include it. The count is computed from this list so
// the copy never drifts from the real number of supported wallets.

export const SUPPORTED_WALLETS = [
  { type: "freighter", name: "Freighter" },
  { type: "albedo", name: "Albedo" },
  { type: "xbull", name: "xBull" },
  { type: "rabet", name: "Rabet" },
  { type: "hot", name: "HOT Wallet" },
  { type: "trezor", name: "Trezor" },
  { type: "lobstr", name: "LOBSTR" },
  { type: "walletconnect", name: "WalletConnect" },
] as const

/** Number of supported wallets, computed from the list above. */
export const SUPPORTED_WALLET_COUNT = SUPPORTED_WALLETS.length

/** Wallet names used in copy, joined into a sentence. */
export const SUPPORTED_WALLET_NAMES = SUPPORTED_WALLETS.map((w) => w.name).join(", ")

// ── Error codes ──────────────────────────────────────────────────────────────
// Hooks return public StellarErrorCodes (e.g. WALLET_NOT_INSTALLED), not the
// internal adapter code "wallet_unavailable". Examples must branch on a real
// code, otherwise they never match.

export const WALLET_ERROR_EXAMPLE = `
import { useWallet, StellarErrorCode } from "use-stellar"

function WalletStatus() {
  const { wallet, error } = useWallet()

  // Wrong: checks an internal adapter code that hooks never return.
  // if (error?.code === "wallet_unavailable") { ... }

  // Right: branch on the public StellarErrorCode.
  if (error?.code === "${WALLET_NOT_INSTALLED}" as StellarErrorCode) {
    return <p>Install Freighter, Albedo, xBull, Rabet, HOT, Trezor, LOBSTR or WalletConnect.</p>
  }

  return <p>{wallet.name}</p>
}
`

// ── Other snippets, checked against source ───────────────────────────────────

export const CONNECT_EXAMPLE = `
import { useWallet } from "use-stellar"

function Connect() {
  const { connect, connected } = useWallet()

  if (connected) return <p>Connected</p>

  return <button onClick={() => connect("testnet")}>Connect wallet</button>
}
`

export const BALANCE_EXAMPLE = `
import { useBalance } from "use-stellar"

function Balance() {
  const { balance, loading, error } = useBalance({ asset: "XLM" })

  if (loading) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>

  return <p>{balance ?? "0"} XLM</p>
}
`

export default {
  SUPPORTED_WALLETS,
  SUPPORTED_WALLET_COUNT,
  SUPPORTED_WALLET_NAMES,
  WALLET_ERROR_EXAMPLE,
  CONNECT_EXAMPLE,
  BALANCE_EXAMPLE,
}
