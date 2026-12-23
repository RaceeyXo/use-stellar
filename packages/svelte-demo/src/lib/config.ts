/**
 * Everything network-shaped lives here, so nothing in the demo can drift onto
 * another network by accident.
 *
 * `STELLAR_SVELTE_NETWORK` is the testnet constant `@use-stellar/svelte`
 * publishes; the cache defaults come from the same package, which re-exports the
 * React-free core values.
 */
import { DEFAULT_GC_TIME, DEFAULT_STALE_TIME, STELLAR_SVELTE_NETWORK } from "@use-stellar/svelte"
import { QueryStore, getNetworkConfig, type NetworkConfig } from "use-stellar/core"

/** The demo is testnet-only. Never swap this for `mainnet`. */
export const NETWORK = STELLAR_SVELTE_NETWORK

export const networkConfig: NetworkConfig = getNetworkConfig(NETWORK)

/**
 * `sendPayment` invalidates the account cache through the store it is handed,
 * so the demo keeps one store for the whole app.
 */
export const queryStore = new QueryStore({
  staleTime: DEFAULT_STALE_TIME,
  gcTime: DEFAULT_GC_TIME,
})
