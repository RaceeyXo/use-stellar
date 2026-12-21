import { WebAuth, Transaction } from "@stellar/stellar-sdk"
import { fetchAnchorInfo } from "../queries/anchor"
import { createStellarError, toStellarError } from "../errors"
import { getWalletAdapter } from "../wallets"
import type { AnchorInfo, NetworkConfig, StellarNetwork, WalletState } from "../types"

export interface Sep10AuthRuntime { network: StellarNetwork; networkConfig: NetworkConfig; wallet: WalletState }
export interface Sep10AuthOptions { homeDomain: string; account?: string; memo?: string; clientDomain?: string; signClientDomain?: (xdr: string, networkPassphrase: string) => Promise<string>; anchor?: AnchorInfo }

export function decodeSep10Expiry(token: string): Date | null {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    if (typeof atob !== "function") return null
    const decoded = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))
    const payload = JSON.parse(decoded) as { exp?: number }
    return payload.exp ? new Date(payload.exp * 1000) : null
  } catch { return null }
}

/**
 * Compares two transactions to verify they are the same challenge with
 * additional signatures. Throws if they differ in any meaningful way.
 */
function validateClientDomainSignedTransaction(original: string, signed: string): void {
  try {
    const originalTx = new Transaction(original, "any")
    const signedTx = new Transaction(signed, "any")

    // Must have same source account
    if (originalTx.source !== signedTx.source) {
      throw new Error("Source account mismatch after client domain signing")
    }

    // Must have same sequence number
    if (originalTx.sequence !== signedTx.sequence) {
      throw new Error("Sequence number mismatch after client domain signing")
    }

    // Must have same number of operations
    if (originalTx.operations.length !== signedTx.operations.length) {
      throw new Error("Operation count mismatch after client domain signing")
    }

    // Must have same operations in same order
    for (let i = 0; i < originalTx.operations.length; i++) {
      const origOp = originalTx.operations[i]
      const signedOp = signedTx.operations[i]

      // Compare operation type
      if (origOp.type !== signedOp.type) {
        throw new Error(`Operation ${i} type mismatch after client domain signing`)
      }

      // For manage data operations, compare key and value
      if (origOp.type === "manageData" && signedOp.type === "manageData") {
        if (origOp.name !== signedOp.name || origOp.value !== signedOp.value) {
          throw new Error(`Operation ${i} data mismatch after client domain signing`)
        }
      }
    }

    // Must have added at least one signature (the client domain signature)
    if (signedTx.signatures.length <= originalTx.signatures.length) {
      throw new Error("No signature added by client domain callback")
    }
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes("after client domain signing")) {
      throw cause
    }
    throw new Error(`Failed to validate client domain signed transaction: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

export async function authenticateSep10(runtime: Sep10AuthRuntime, options: Sep10AuthOptions): Promise<string> {
  const { wallet, network, networkConfig } = runtime
  if (!wallet.connected || !wallet.address || !wallet.wallet) throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected")
  if (wallet.walletNetwork && wallet.walletNetwork !== network) throw createStellarError("WRONG_NETWORK", "Network mismatch")
  const anchor = options.anchor ?? await fetchAnchorInfo(options.homeDomain, network)
  if (!anchor.webAuthEndpoint) throw createStellarError("VALIDATION_ERROR", "Anchor does not specify a WEB_AUTH_ENDPOINT")
  if (!anchor.signingKey) throw createStellarError("VALIDATION_ERROR", "Anchor does not specify a SIGNING_KEY")

  // Validate that clientDomain callback is provided when clientDomain is set
  if (options.clientDomain && !options.signClientDomain) {
    throw createStellarError("VALIDATION_ERROR", "signClientDomain callback is required when clientDomain is provided")
  }

  const account = options.account || wallet.address

  try {
    const challengeUrl = new URL(anchor.webAuthEndpoint)
    challengeUrl.searchParams.set("account", account)
    challengeUrl.searchParams.set("home_domain", options.homeDomain)
    if (options.memo) challengeUrl.searchParams.set("memo", options.memo)
    if (options.clientDomain) challengeUrl.searchParams.set("client_domain", options.clientDomain)
    const challengeResponse = await fetch(challengeUrl, { headers: { "Content-Type": "application/json" } })
    if (!challengeResponse.ok) throw new Error(`Failed to fetch challenge: ${challengeResponse.statusText}`)
    const challengeXdr = (await challengeResponse.json() as { transaction?: string }).transaction
    if (!challengeXdr) throw createStellarError("SEP10_VALIDATION_FAILED", "Invalid challenge response: missing transaction")

    let validation: ReturnType<typeof WebAuth.readChallengeTx>
    try {
      validation = WebAuth.readChallengeTx(challengeXdr, anchor.signingKey, networkConfig.networkPassphrase, options.homeDomain, challengeUrl.hostname)
    } catch (cause) {
      throw createStellarError("SEP10_VALIDATION_FAILED", `Challenge validation failed: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
    if (validation.clientAccountID !== account) throw createStellarError("SEP10_VALIDATION_FAILED", "Challenge validation failed: client account ID mismatch")
    const expiresAt = Number((validation as unknown as { tx?: { timeBounds?: { maxTime?: string } } }).tx?.timeBounds?.maxTime ?? 0)

    // Check if the challenge has a client_domain operation
    const hasClientDomainOp = validation.clientDomainAccountID !== null
    if (options.clientDomain && !hasClientDomainOp) {
      throw createStellarError("SEP10_VALIDATION_FAILED", "Challenge does not include client_domain operation despite clientDomain being requested")
    }

    let signedXdr: string
    try {
      signedXdr = await getWalletAdapter(wallet.wallet).signTransaction(challengeXdr, { address: wallet.address, network, networkPassphrase: networkConfig.networkPassphrase })
    } catch {
      throw createStellarError("WALLET_REQUEST_REJECTED", "The user rejected the request in their wallet.")
    }
    if (expiresAt > 0 && Math.floor(Date.now() / 1000) >= expiresAt) {
      throw createStellarError("SEP10_VALIDATION_FAILED", "The SEP-10 challenge expired while waiting for the wallet signature. Retry authentication.")
    }

    // If clientDomain is set, obtain and add the client domain signature
    if (options.clientDomain && options.signClientDomain) {
      try {
        const clientDomainSignedXdr = await options.signClientDomain(signedXdr, networkConfig.networkPassphrase)
        // Validate that the returned transaction is the same with added signatures
        validateClientDomainSignedTransaction(signedXdr, clientDomainSignedXdr)
        signedXdr = clientDomainSignedXdr
      } catch (cause) {
        throw createStellarError("SEP10_VALIDATION_FAILED", `Client domain signing failed: ${cause instanceof Error ? cause.message : String(cause)}`)
      }
    }

    const submit = await fetch(anchor.webAuthEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transaction: signedXdr }) })
    if (!submit.ok) throw new Error(`Failed to submit challenge: ${submit.statusText}`)
    const token = (await submit.json() as { token?: string }).token
    if (!token) throw new Error("Invalid response: missing JWT token")
    return token
  } catch (cause) {
    const error = toStellarError(cause)
    if (error?.code === "UNKNOWN_ERROR" && cause instanceof Error && cause.message.includes("challenge")) {
      throw createStellarError("SEP10_VALIDATION_FAILED", cause.message)
    }
    throw error ?? cause
  }
}
