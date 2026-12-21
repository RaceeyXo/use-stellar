import { StrKey } from "@stellar/stellar-sdk"
import { accountKey } from "../cache/keys"
import { createStellarError, toStellarError } from "../errors"
import { NETWORK_PASSPHRASES } from "../types"
import type { NetworkConfig, StellarNetwork, WalletState } from "../types"

export interface FriendbotRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore: { invalidate: (key: readonly unknown[]) => void }
}

export async function fundWithFriendbot(
  runtime: FriendbotRuntime,
  address?: string
): Promise<void> {
  // Refused in every case: by name, and by passphrase so a custom network
  // config that points at the public network cannot slip through.
  if (
    runtime.network === "mainnet" ||
    runtime.networkConfig?.networkPassphrase === NETWORK_PASSPHRASES.mainnet
  )
    throw createStellarError("VALIDATION_ERROR", "Friendbot is not available on mainnet.")
  const target = address ?? runtime.wallet.address
  if (!target)
    throw createStellarError(
      "WALLET_NOT_CONNECTED",
      "No address provided and wallet is not connected."
    )
  if (!StrKey.isValidEd25519PublicKey(target))
    throw createStellarError(
      "VALIDATION_ERROR",
      "Invalid destination address. Must be a valid Ed25519 public key (starts with G)."
    )
  const endpoint = runtime.networkConfig.friendbotUrl
  if (!endpoint)
    throw createStellarError(
      "VALIDATION_ERROR",
      `Friendbot is not configured for the ${runtime.network} network. ` +
        "Set networkConfig.friendbotUrl to your network's Friendbot, for example " +
        '"http://localhost:8000/friendbot" for stellar/quickstart.'
    )
  try {
    const response = await fetch(`${endpoint}?addr=${encodeURIComponent(target)}`)
    if (!response.ok) {
      // Some fetch polyfills and test doubles have no text(); treat that as empty.
      const body = typeof response.text === "function" ? await response.text().catch(() => "") : ""
      if (response.status === 400 && isAlreadyFunded(body)) {
        throw createStellarError("ALREADY_FUNDED", "Account already exists and is funded.")
      }
      // Any other failure keeps its real reason instead of a guessed one.
      throw createStellarError(
        "NETWORK_ERROR",
        `Friendbot failed with status ${response.status}: ${describe(body) || response.statusText}`,
        { raw: body }
      )
    }
    runtime.queryStore.invalidate(
      accountKey(runtime.networkConfig.horizonUrl, runtime.network, target)
    )
  } catch (cause) {
    throw toStellarError(cause) ?? cause
  }
}

/**
 * Whether a Friendbot 400 says the account already exists. Friendbot answers
 * with a Horizon problem document: older versions carry the
 * `op_already_exists` result code, newer ones a detail such as "account
 * already funded to starting balance".
 */
function isAlreadyFunded(body: string): boolean {
  try {
    const problem = JSON.parse(body) as {
      detail?: string
      extras?: { result_codes?: { operations?: string[] } }
    }
    if (problem.extras?.result_codes?.operations?.includes("op_already_exists")) return true
    if (typeof problem.detail === "string") return ALREADY_FUNDED_TEXT.test(problem.detail)
  } catch {
    // Not JSON: fall through to the text check.
  }
  return ALREADY_FUNDED_TEXT.test(body)
}

const ALREADY_FUNDED_TEXT = /already[\s_-]*(exists?|funded)|createAccountAlreadyExist/i

/** The problem document's detail, or the raw body, for the error message. */
function describe(body: string): string {
  try {
    const problem = JSON.parse(body) as { detail?: string; title?: string }
    return problem.detail ?? problem.title ?? body
  } catch {
    return body
  }
}
