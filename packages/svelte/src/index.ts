// packages/svelte/src/index.ts — Svelte 5 runes for the Stellar network.
//
// Everything here comes from the React-free `use-stellar/core` entry,
// so importing this package never loads React.

export { DEFAULT_STALE_TIME, DEFAULT_GC_TIME } from "use-stellar/core"
export type { QueryConfig } from "use-stellar/core"

export { useWallet } from "./wallet.svelte.js"
export type { UseWalletOptions, UseWalletReturn } from "./wallet.svelte.js"

export {
  useSendPayment,
  useAddTrustline,
  usePathPayment,
} from "./actions.svelte.js"
export type {
  ActionStatus,
  ActionError,
  ActionRuntimeContext,
  UseActionReturn,
} from "./actions.svelte.js"

/**
 * Svelte entry for @use-stellar/svelte.
 * The package does not import React.
 */
export const STELLAR_SVELTE_NETWORK = "testnet" as const

export function createStellarSvelte(options?: { network?: "testnet" }): {
  network: "testnet"
} {
  return { network: options?.network ?? "testnet" }
}
