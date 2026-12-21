import type { CustomNetworkConfig, NetworkConfig, StellarNetwork, WalletState } from "../types"
import { NETWORK_CONFIGS } from "../types"
import { createStellarError } from "../errors"

/** Where to pick an RPC provider for networks with no default. */
export const RPC_PROVIDERS_URL = "https://developers.stellar.org/docs/data/apis/rpc/providers"

/**
 * The Soroban RPC URL for this network config.
 *
 * Mainnet ships no default RPC URL, so Horizon-only apps need no extra config
 * and Soroban features fail with an error that says what to set.
 *
 * @throws {StellarError} `VALIDATION_ERROR` when no RPC URL is configured.
 */
export function requireSorobanUrl(
  config: Pick<NetworkConfig, "sorobanUrl"> & { network?: string }
): string {
  if (config.sorobanUrl) return config.sorobanUrl
  throw createStellarError(
    "VALIDATION_ERROR",
    `No Soroban RPC URL is configured for ${config.network ?? "this network"}. ` +
      "Set networkConfig.sorobanUrl on StellarProvider (or the Vue plugin) to an RPC " +
      `provider's URL. Providers: ${RPC_PROVIDERS_URL}`
  )
}

/**
 * The one network check for write actions: the provider's network is the
 * source of truth, compared with the network the wallet reports.
 *
 * `wallet.network` is not used: it records the network at connect time and
 * goes stale when the app switches networks.
 *
 * @throws {StellarError} `WRONG_NETWORK` when the wallet is on another network.
 */
export function assertWalletNetwork(
  network: StellarNetwork,
  wallet: Pick<WalletState, "walletNetwork">
): void {
  if (wallet.walletNetwork && wallet.walletNetwork !== network) {
    throw createStellarError(
      "WRONG_NETWORK",
      `Network mismatch: the app is on ${network} but the wallet is on ${wallet.walletNetwork}. ` +
        `Switch your wallet to ${network}, then call refreshWalletNetwork().`
    )
  }
}

/** Resolve built-in or custom network settings without framework dependencies. */
export function resolveNetworkConfig(
  network: StellarNetwork,
  override?: CustomNetworkConfig
): NetworkConfig {
  const builtIn = network === "custom" ? undefined : NETWORK_CONFIGS[network]
  if (!override) {
    if (!builtIn) {
      throw new Error(
        'use-stellar: network="custom" requires a networkConfig with ' +
          "`horizonUrl`, `sorobanUrl`, and `networkPassphrase`. " +
          'Example: { horizonUrl: "http://localhost:8000", ' +
          'sorobanUrl: "http://localhost:8000/soroban/rpc", ' +
          'networkPassphrase: "Standalone Network ; February 2017" }'
      )
    }
    return builtIn
  }

  const { horizonUrl, sorobanUrl, networkPassphrase, friendbotUrl } = override
  if (typeof horizonUrl !== "string" || horizonUrl.trim() === "") {
    throw new Error(
      "use-stellar: Invalid networkConfig — `horizonUrl` is required when providing a custom networkConfig. " +
        'Example: { horizonUrl: "https://horizon.my-node.com", sorobanUrl: "..." }'
    )
  }
  if (typeof sorobanUrl !== "string" || sorobanUrl.trim() === "") {
    throw new Error(
      "use-stellar: Invalid networkConfig — `sorobanUrl` is required when providing a custom networkConfig. " +
        'Example: { horizonUrl: "...", sorobanUrl: "https://rpc.my-node.com" }'
    )
  }

  const hasPassphrase = typeof networkPassphrase === "string" && networkPassphrase.trim() !== ""
  if (!hasPassphrase && !builtIn) {
    throw new Error(
      'use-stellar: Invalid networkConfig — `networkPassphrase` is required when network="custom". ' +
        "There is no default passphrase for a network this library ships no configuration for, and " +
        "guessing one would sign transactions that the target network rejects. " +
        'Example: { networkPassphrase: "Standalone Network ; February 2017" }'
    )
  }
  return {
    network,
    horizonUrl: horizonUrl.trim(),
    sorobanUrl: sorobanUrl.trim(),
    networkPassphrase: hasPassphrase ? networkPassphrase.trim() : builtIn!.networkPassphrase,
    friendbotUrl: friendbotUrl?.trim() || builtIn?.friendbotUrl,
  }
}
