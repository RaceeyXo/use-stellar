import { createStellarError } from "../errors"
import { getWalletAdapter } from "../wallets"
import type { NetworkConfig, SignedMessage, StellarNetwork, WalletState } from "../types"

export interface SignMessageParams {
  message: string
  wallet: WalletState
  network: StellarNetwork
  networkConfig: NetworkConfig
}

/**
 * Signs a plain message with the connected wallet (SEP-53).
 *
 * Throws WALLET_NOT_CONNECTED when no wallet is connected, or WALLET_UNSUPPORTED
 * when the connected wallet adapter does not support message signing.
 */
export async function signMessage({
  message,
  wallet,
  network,
  networkConfig,
}: SignMessageParams): Promise<SignedMessage> {
  if (!wallet.connected || !wallet.address || !wallet.wallet) {
    throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
  }

  const adapter = getWalletAdapter(wallet.wallet)
  if (!adapter.signMessage) {
    throw createStellarError(
      "WALLET_UNSUPPORTED",
      `${adapter.metadata.name} cannot sign messages.`
    )
  }

  const signature = await adapter.signMessage(message, {
    address: wallet.address,
    network,
    networkPassphrase: networkConfig.networkPassphrase,
  })

  return { message, address: wallet.address, signature }
}
