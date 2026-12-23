import type { StellarNetwork } from "../types"
import type { WalletAdapter, WalletNetworkState, WalletNetworkDetails } from "./types"
import { WalletAdapterError } from "./types"
import { FREIGHTER_WALLET_TYPE, resolveNetworkFromPassphrase } from "./constants"

/** How often (ms) the Freighter watcher polls the extension for changes. */
const WATCH_INTERVAL = 3_000

/** The subset of `@stellar/freighter-api` this adapter uses. */
interface FreighterApi {
  getNetworkDetails: () => Promise<{
    network: string
    networkUrl: string
    networkPassphrase: string
    error?: { message: string }
  }>
  isConnected: () => Promise<{ isConnected: boolean; error?: { message: string } }>
  isAllowed: () => Promise<{ isAllowed: boolean; error?: { message: string } }>
  requestAccess: () => Promise<{ address: string; error?: { message: string } }>
  signTransaction: (
    xdr: string,
    options: { networkPassphrase: string; address: string }
  ) => Promise<{ signedTxXdr: string; error?: { message: string } }>
  signAuthEntry: (
    entryXdr: string,
    options: { networkPassphrase: string; address: string }
  ) => Promise<{ signedAuthEntry: string | null; error?: { message: string } }>
  signMessage: (
    message: string,
    options: { networkPassphrase: string; address: string }
  ) => Promise<{
    signedMessage: string | Uint8Array | null
    signerAddress: string
    error?: { message: string }
  }>
  WatchWalletChanges: new (interval: number) => {
    watch: (
      cb: (params: {
        address: string
        network: string
        networkPassphrase: string
        error?: { message: string }
      }) => void
    ) => { error?: { message: string } }
    stop: () => void
  }
}

let freighterPromise: Promise<FreighterApi> | null = null
let freighterResolved: FreighterApi | null = null

/**
 * Loads `@stellar/freighter-api` lazily and caches it.
 *
 * Freighter is an optional peer dependency — a consumer who only uses another
 * wallet should not have to install it. The dynamic import also keeps the SDK
 * out of the SSR bundle: as a real deferred module it is not inlined into the
 * build output, so a security fix in Freighter's API can be applied by the
 * application without a release of this library.
 *
 * When the package is missing, the import rejects with a module resolution
 * error, which is surfaced as a typed `wallet_unavailable` naming the package
 * to install — never as an unhandled rejection or a raw bundler error.
 */
async function loadFreighter(): Promise<FreighterApi> {
  if (freighterResolved) return freighterResolved
  if (!freighterPromise) {
    freighterPromise = (async () => {
      try {
        const mod = (await import("@stellar/freighter-api")) as unknown as FreighterApi
        freighterResolved = mod
        return mod
      } catch {
        // Drop the rejected promise so a later call retries the import
        // instead of replaying this failure until the page is reloaded.
        freighterPromise = null
        throw new WalletAdapterError(
          "wallet_unavailable",
          'Package "@stellar/freighter-api" is not installed. ' +
            "Install it to use the Freighter wallet: npm install @stellar/freighter-api"
        )
      }
    })()
  }
  return freighterPromise
}

async function getFreighterNetworkDetails(_network: StellarNetwork): Promise<WalletNetworkDetails> {
  const freighter = await loadFreighter()
  const details = await freighter.getNetworkDetails()
  if (details.error) {
    throw new WalletAdapterError("wallet_access_rejected", details.error.message)
  }

  return {
    network: resolveNetworkFromPassphrase(details.networkPassphrase),
    networkPassphrase: details.networkPassphrase,
  }
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

function bytesToBase64(bytes: Uint8Array): string {
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63]
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : "="
    out += i + 2 < bytes.length ? BASE64[n & 63] : "="
  }
  return out
}

export const freighterAdapter: WalletAdapter = {
  metadata: {
    type: FREIGHTER_WALLET_TYPE,
    name: "Freighter",
    supported: true,
    platforms: ["web"],
  },

  async isAvailable() {
    if (typeof navigator !== "undefined" && navigator.product === "ReactNative") return false
    // A missing package or a failing extension means "not available", so a
    // wallet picker can list the other wallets instead of failing.
    try {
      const freighter = await loadFreighter()
      const connection = await freighter.isConnected()
      return Boolean(connection.isConnected && !connection.error)
    } catch {
      return false
    }
  },

  async connect(network) {
    if (typeof navigator !== "undefined" && navigator.product === "ReactNative") {
      throw new WalletAdapterError(
        "wallet_unavailable",
        "Freighter cannot be used inside a native app."
      )
    }

    const freighter = await loadFreighter()
    const connection = await freighter.isConnected()
    if (connection.error || !connection.isConnected) {
      throw new WalletAdapterError(
        "wallet_unavailable",
        "Freighter wallet not found. Install the Freighter browser extension and try again."
      )
    }

    const access = await freighter.requestAccess()
    if (access.error) {
      throw new WalletAdapterError("wallet_access_rejected", access.error.message)
    }

    if (!access.address) {
      throw new WalletAdapterError(
        "wallet_access_rejected",
        "Freighter did not return a wallet address."
      )
    }

    const networkDetails = await getFreighterNetworkDetails(network)

    return {
      address: access.address,
      wallet: FREIGHTER_WALLET_TYPE,
      ...networkDetails,
    }
  },

  getNetworkDetails: getFreighterNetworkDetails,

  async resolveNetwork(): Promise<WalletNetworkState> {
    const freighter = await loadFreighter()
    const details = await freighter.getNetworkDetails()
    if (details.error) {
      throw new WalletAdapterError("wallet_access_rejected", details.error.message)
    }

    return {
      network: resolveNetworkFromPassphrase(details.networkPassphrase),
      networkPassphrase: details.networkPassphrase,
    }
  },

  async canAutoConnect() {
    // `isAllowed` answers "has this origin already been approved?" without
    // raising a dialog. Only then can connect() complete silently.
    const freighter = await loadFreighter()
    const connection = await freighter.isConnected()
    if (connection.error || !connection.isConnected) return false

    const allowed = await freighter.isAllowed()
    return Boolean(allowed.isAllowed && !allowed.error)
  },

  subscribe(handler) {
    // The adapter contract is synchronous (`subscribe` returns an
    // unsubscribe). Freighter loads asynchronously, but by the time `subscribe`
    // runs the module has already been loaded by a successful `connect()` —
    // so build the watcher synchronously from the cached module. Only when the
    // module is not loaded yet (defensive) do we fall back to awaiting it.
    let watcher: {
      watch: (
        cb: (params: {
          address: string
          network: string
          networkPassphrase: string
          error?: { message: string }
        }) => void
      ) => { error?: { message: string } }
      stop: () => void
    } | null = null
    let stopped = false

    const startWatch = (mod: FreighterApi) => {
      if (stopped) return
      watcher = new mod.WatchWalletChanges(WATCH_INTERVAL)

      watcher.watch(({ address, networkPassphrase, error }) => {
        // A transient extension error (locked wallet, revoked access) is not a
        // change worth reporting — the next tick reports the real state.
        if (error) return

        handler({
          address: address || null,
          network: resolveNetworkFromPassphrase(networkPassphrase),
          networkPassphrase,
        })
      })
    }

    if (freighterResolved) {
      startWatch(freighterResolved)
    } else {
      void loadFreighter()
        .then(startWatch)
        .catch(() => {
          // The optional peer is missing. `connect` already surfaced
          // `wallet_unavailable`, so there is nothing to watch — and nothing
          // to report synchronously through `subscribe`'s contract.
        })
    }

    return () => {
      stopped = true
      watcher?.stop()
    }
  },

  async signTransaction(xdr, options) {
    const freighter = await loadFreighter()
    const signedTransaction = await freighter.signTransaction(xdr, {
      networkPassphrase: options.networkPassphrase,
      address: options.address,
    })

    if (signedTransaction.error) {
      throw new WalletAdapterError("wallet_sign_failed", signedTransaction.error.message)
    }

    if (!signedTransaction.signedTxXdr) {
      throw new WalletAdapterError(
        "wallet_sign_failed",
        "Freighter did not return a signed transaction."
      )
    }

    return signedTransaction.signedTxXdr
  },
  async signAuthEntry(preimageXdr, options) {
    const freighter = await loadFreighter()
    const signed = await freighter.signAuthEntry(preimageXdr, {
      networkPassphrase: options.networkPassphrase,
      address: options.address,
    })

    if (signed.error) {
      throw new WalletAdapterError("wallet_sign_failed", signed.error.message)
    }

    if (!signed.signedAuthEntry) {
      throw new WalletAdapterError(
        "wallet_sign_failed",
        "Freighter did not return a signed authorization entry."
      )
    }

    return signed.signedAuthEntry
  },

  async signMessage(message, options) {
    const freighter = await loadFreighter()
    const signed = await freighter.signMessage(message, {
      networkPassphrase: options.networkPassphrase,
      address: options.address,
    })

    if (signed.error) {
      throw new WalletAdapterError("wallet_sign_failed", signed.error.message)
    }
    if (!signed.signedMessage) {
      throw new WalletAdapterError("wallet_sign_failed", "Freighter did not return a signature.")
    }
    if (signed.signerAddress && signed.signerAddress !== options.address) {
      throw new WalletAdapterError(
        "wallet_sign_failed",
        `Freighter signed with ${signed.signerAddress}, not ${options.address}.`
      )
    }

    // Freighter 5+ returns base64; older versions return the raw bytes.
    return typeof signed.signedMessage === "string"
      ? signed.signedMessage
      : bytesToBase64(signed.signedMessage)
  },
}
