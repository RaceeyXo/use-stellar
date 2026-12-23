import { createStellarError, toStellarError } from "../errors"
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
 * when the connected wallet adapter does not support message signing. Wallet
 * errors are converted to `StellarError` here (a rejected prompt is
 * `WALLET_REQUEST_REJECTED`), so every framework sees the same codes.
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
    throw createStellarError("WALLET_UNSUPPORTED", `${adapter.metadata.name} cannot sign messages.`)
  }

  let signature: string
  try {
    signature = await adapter.signMessage(message, {
      address: wallet.address,
      network,
      networkPassphrase: networkConfig.networkPassphrase,
    })
  } catch (err) {
    throw toStellarError(err)
  }

  return { message, address: wallet.address, signature }
}
