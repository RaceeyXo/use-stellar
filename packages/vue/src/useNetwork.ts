import { computed, type ComputedRef } from "vue"
import type { WalletNetworkId } from "use-stellar/core"
import { useStellarRuntime, type StellarRuntime } from "./plugin"
import type { NetworkConfig, StellarNetwork } from "./types"

export interface UseNetworkReturn {
  network: ComputedRef<StellarNetwork>
  networkConfig: ComputedRef<NetworkConfig>
  isTestnet: ComputedRef<boolean>
  isMainnet: ComputedRef<boolean>
  /** The network the connected wallet reports, or `null` when unknown. */
  walletNetwork: ComputedRef<WalletNetworkId | null>
  /** `true` when a connected wallet signs for a different passphrase than the app's. */
  isMismatch: ComputedRef<boolean>
  switchNetwork: StellarRuntime["switchNetwork"]
}

/**
 * The active network as read-only refs, plus `switchNetwork` to move the
 * running app to another one. A switch never disconnects the wallet;
 * `isMismatch` reports a wallet left on the other network instead.
 *
 * @example
 * const { network, isMismatch, switchNetwork } = useNetwork()
 * switchNetwork("futurenet")
 */
export function useNetwork(): UseNetworkReturn {
  const runtime = useStellarRuntime()
  const network = computed(() => runtime.network)
  const networkConfig = computed(() => runtime.networkConfig)

  return {
    network,
    networkConfig,
    isTestnet: computed(() => network.value === "testnet"),
    isMainnet: computed(() => network.value === "mainnet"),
    walletNetwork: computed(() => runtime.wallet.walletNetwork ?? null),
    isMismatch: computed(() => {
      const { connected, walletNetworkPassphrase } = runtime.wallet
      if (!connected || !walletNetworkPassphrase) return false
      return walletNetworkPassphrase !== networkConfig.value.networkPassphrase
    }),
    switchNetwork: (next, config) => runtime.switchNetwork(next, config),
  }
}
