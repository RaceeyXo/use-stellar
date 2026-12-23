import type { StellarNetwork, WalletNetworkId, WalletType } from "../types"

export type WalletAdapterErrorCode =
  | "wallet_unavailable"
  | "wallet_unsupported"
  | "wallet_access_rejected"
  | "wallet_network_mismatch"
  | "wallet_sign_failed"

export class WalletAdapterError extends Error {
  constructor(
    public readonly code: WalletAdapterErrorCode,
    message: string
  ) {
    super(message)
    this.name = "WalletAdapterError"
  }
}

export interface WalletAdapterMetadata {
  type: WalletType
  name: string
  supported: boolean
  platforms?: ("web" | "native")[]
}

export interface WalletNetworkDetails {
  network: StellarNetwork
  networkPassphrase: string
}

export interface WalletConnection extends WalletNetworkDetails {
  address: string
  wallet: WalletType
}

export interface SignTransactionOptions extends WalletNetworkDetails {
  address: string
}

/** The account and network a message is signed for. */
export type SignMessageOptions = SignTransactionOptions

/**
 * The network a wallet reports it is actually on, right now.
 *
 * Unlike {@link WalletNetworkDetails} this is descriptive, not prescriptive:
 * it never throws on a passphrase the SDK does not recognise, it reports it as
 * `network: "custom"` so a private or standalone network is a value the UI can
 * render rather than an error that breaks the hook.
 */
export interface WalletNetworkState {
  network: WalletNetworkId
  networkPassphrase: string
}

/**
 * A change the wallet reported about itself — the user switched account or
 * network inside the extension.
 *
 * `address` is `null` when the wallet reported a change it could not attribute
 * to an account (for example after the user locked the extension).
 */
export interface WalletChange {
  address: string | null
  network: WalletNetworkId
  networkPassphrase: string
  /**
   * `true` when the wallet ended the session itself (for example the user
   * removed the pairing in a WalletConnect wallet). The app is then no longer
   * connected, which a `null` address alone does not say.
   */
  disconnected?: boolean
}

export interface WalletAdapter {
  metadata: WalletAdapterMetadata
  isAvailable: () => Promise<boolean>
  connect: (network: StellarNetwork) => Promise<WalletConnection>
  disconnect?: () => void | Promise<void>
  getNetworkDetails: (network: StellarNetwork) => Promise<WalletNetworkDetails>
  signTransaction: (xdr: string, options: SignTransactionOptions) => Promise<string>
  /**
   * Signs a Soroban authorization entry. `preimageXdr` is the base64
   * `HashIdPreimage` of the entry; resolves with the base64 ed25519 signature
   * of its hash, made by `options.address`.
   *
   * Used when a contract call needs the approval of an account other than the
   * transaction source. Adapters whose wallet cannot do this omit it.
   */
  signAuthEntry?: (preimageXdr: string, options: SignTransactionOptions) => Promise<string>

  /**
   * Signs a plain message in the SEP-53 format and resolves with the
   * signature in base64, whatever encoding the wallet returns.
   *
   * Adapters whose wallet cannot sign messages omit it; `useSignMessage` then
   * reports `WALLET_UNSUPPORTED`.
   */
  signMessage?: (message: string, options: SignMessageOptions) => Promise<string>
  /**
   * Reports the network the wallet is currently on without asserting it is the
   * one the app asked for, and without prompting the user.
   *
   * Adapters that cannot answer this (Albedo confirms the network per-request
   * rather than exposing a current one) simply omit it.
   */
  resolveNetwork?: () => Promise<WalletNetworkState>
  /**
   * Reports whether the wallet can reconnect silently — the app is already
   * approved, so `connect()` will not raise an approval dialog.
   *
   * Used by autoconnect: when this returns `false`, the session is restored as
   * intent only (the wallet is pre-selected) rather than as a connection.
   * Adapters that always prompt omit it, which is read as "would prompt".
   *
   * `network` is the network the app is about to connect to. An adapter whose
   * approvals are per network (WalletConnect sessions are per chain) answers
   * for that network: a session approved for mainnet does not make a silent
   * testnet connection possible.
   */
  canAutoConnect?: (network?: StellarNetwork) => Promise<boolean>
  /**
   * Subscribes to the wallet's own change notifications — account switches and
   * network switches made inside the extension.
   *
   * Returns an unsubscribe function. Adapters that cannot report changes omit
   * this entirely; nothing in the hooks branches on wallet type.
   */
  subscribe?: (handler: (change: WalletChange) => void) => () => void
}
