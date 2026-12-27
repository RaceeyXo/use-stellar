// @use-stellar/svelte: Svelte 5 runes for the Stellar network.
//
// Everything comes from the React-free `use-stellar/core` entry, so importing
// this package never loads React. The `.svelte.js` modules hold runes and are
// compiled by the app's own Svelte toolchain (SvelteKit or vite-plugin-svelte).

export { DEFAULT_STALE_TIME, DEFAULT_GC_TIME } from "use-stellar/core"
export type { QueryConfig } from "use-stellar/core"

export { createStellarRuntime, getStellarRuntime, setStellarContext } from "./runtime.svelte.js"
export type {
  StellarContextOptions,
  StellarRuntime,
  SvelteQueryConfig,
  SvelteStellarNetwork,
} from "./runtime.svelte.js"

export { useBalance } from "./balance.svelte.js"
export type { UseBalanceOptions, UseBalanceReturn } from "./balance.svelte.js"
export { useAccount, useAccountExists } from "./account.svelte.js"
export type {
  AccountExistsReason,
  UseAccountOptions,
  UseAccountReturn,
  UseAccountExistsOptions,
  UseAccountExistsReturn,
} from "./account.svelte.js"

export { useWallet } from "./wallet.svelte.js"
export type { UseWalletReturn } from "./wallet.svelte.js"

export { useSendPayment, useAddTrustline, usePathPayment } from "./actions.svelte.js"
export type {
  UseSendPaymentReturn,
  UseAddTrustlineReturn,
  UsePathPaymentReturn,
} from "./actions.svelte.js"

export {
  ANONYMOUS_SIMULATION_SOURCE,
  useSorobanContract,
  useContractEvents,
} from "./soroban.svelte.js"
export type {
  UseSorobanContractOptions,
  UseSorobanContractReturn,
  UseContractEventsOptions,
  UseContractEventsReturn,
} from "./soroban.svelte.js"

export type { MaybeGetter } from "./internal/getter.js"

/** The network the package defaults to. Every example and test uses it. */
export const STELLAR_SVELTE_NETWORK = "testnet" as const
