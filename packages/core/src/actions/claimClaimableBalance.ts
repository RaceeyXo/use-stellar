import { Operation, TransactionBuilder } from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions, DEFAULT_TRANSACTION_TIMEOUT } from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { assertWalletNetwork } from "../runtime/network"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
// From the module itself, not the "../cache" index, which re-exports the React `useQuery`.
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  ClaimClaimableBalanceOptions,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  TransactionResult,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The most operations one transaction can hold. */
export const MAX_CLAIMS_PER_TRANSACTION = 100

const BALANCE_ID = /^[0-9a-f]{72}$/i

/** The narrow view of the runtime {@link claimClaimableBalance} needs. */
export interface ClaimClaimableBalanceRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  /** When given, the claimant's account and claimable balances are invalidated after success. */
  queryStore?: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

/**
 * Marks a submission Horizon rejected (`successful: false`). The error carries
 * `.hash`, the same contract as `sendPayment`.
 */
export function isClaimSubmissionFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    (error as { isSubmissionFailure?: boolean }).isSubmissionFailure
  )
}

/** Checks the ids and returns them as a list. */
function toBalanceIds(balanceId: ClaimClaimableBalanceOptions["balanceId"]): string[] {
  const ids = Array.isArray(balanceId) ? balanceId : [balanceId]
  if (ids.length === 0) {
    throw createStellarError("VALIDATION_ERROR", "Pass at least one claimable balance id.")
  }
  if (ids.length > MAX_CLAIMS_PER_TRANSACTION) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `One transaction can claim at most ${MAX_CLAIMS_PER_TRANSACTION} balances, got ${ids.length}.`
    )
  }
  const seen = new Set<string>()
  for (const id of ids) {
    if (typeof id !== "string" || !BALANCE_ID.test(id)) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `"${String(id)}" is not a claimable balance id. Pass the 72-character hex id.`
      )
    }
    const normalized = id.toLowerCase()
    if (seen.has(normalized)) {
      throw createStellarError("VALIDATION_ERROR", `Balance ${id} is listed more than once.`)
    }
    seen.add(normalized)
  }
  return ids
}

/** True when the account can hold `asset` (Horizon's `native` or `CODE:ISSUER`). */
function canHold(account: string, balances: unknown, asset: string): boolean {
  if (asset === "native") return true
  const [code, issuer] = asset.split(":")
  // An issuer holds its own asset without a trustline.
  if (issuer === account) return true
  if (!Array.isArray(balances)) return true
  return balances.some(
    (balance: { asset_code?: string; asset_issuer?: string }) =>
      balance.asset_code === code && balance.asset_issuer === issuer
  )
}

/**
 * Builds, signs, and submits one transaction that claims one claimable
 * balance, or up to 100 of them, for the connected account.
 *
 * Before the wallet opens, each balance is read from Horizon. A balance of an
 * issued asset the account has no trustline for is refused with
 * `NO_TRUSTLINE`, since the claim would fail on the network.
 *
 * After success, the claimant's account and claimable balances are
 * invalidated, as is the account of each balance's sponsor, whose reserve is
 * released.
 *
 * @throws {StellarError} on every non-success path: `WALLET_NOT_CONNECTED`,
 *         `VALIDATION_ERROR` (bad ids, or not in a browser), `WRONG_NETWORK`,
 *         `NETWORK_ERROR` when offline, `NOT_FOUND` for an unknown balance,
 *         `NO_TRUSTLINE`, a mapped submission error (marked, see
 *         {@link isClaimSubmissionFailure}), or `TX_TIMEOUT` carrying the
 *         hash on a 504. An abort rethrows the original error.
 */
export async function claimClaimableBalance(
  runtime: ClaimClaimableBalanceRuntime,
  options: ClaimClaimableBalanceOptions
): Promise<TransactionResult> {
  const { network, networkConfig, wallet, queryStore, onPhase } = runtime

  if (!wallet.connected || !wallet.address || !wallet.wallet) {
    throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
  }

  if (!canSignTransactions()) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "Transaction signing is only available in the browser or React Native. " +
        'Move your component to a "use client" boundary in Next.js / Remix.'
    )
  }

  assertWalletNetwork(network, wallet)

  // Fail fast offline — a signed transaction is never queued for later.
  if (!onlineManager.isOnline()) throw offlineError()

  const ids = toBalanceIds(options.balanceId)
  const address = wallet.address

  let txHash = ""
  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const sourceAcc = await server.loadAccount(address)

    let records: { id: string; asset: string; sponsor?: string }[]
    try {
      records = await Promise.all(
        ids.map(id => server.claimableBalances().claimableBalance(id).call())
      )
    } catch (err) {
      throw toStellarError(err, { notFoundCode: "NOT_FOUND" }) ?? err
    }

    const untrusted = records.find(record => !canHold(address, sourceAcc.balances, record.asset))
    if (untrusted) {
      throw createStellarError(
        "NO_TRUSTLINE",
        `The account has no trustline for ${untrusted.asset.split(":")[0]}, the asset of ` +
          `balance ${untrusted.id}. Add one with addTrustline() before claiming.`
      )
    }

    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)

    const builder = new TransactionBuilder(sourceAcc, { fee, networkPassphrase })
    for (const balanceId of ids)
      builder.addOperation(Operation.claimClaimableBalance({ balanceId }))
    const tx = builder.setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT).build()

    // Computed before signing so a 504 can still be tracked by hash.
    txHash = bytesToHex(tx.hash())

    const adapter = getWalletAdapter(wallet.wallet)
    onPhase?.("signing")
    const signedXdr = await adapter.signTransaction(tx.toXdr(), {
      address,
      network,
      networkPassphrase,
    })

    const signed = TransactionBuilder.fromXdr(signedXdr, networkPassphrase)
    onPhase?.("submitting")
    const res = await server.submitTransaction(signed)
    onPhase?.("confirming")

    if (!res.successful) {
      throw Object.assign(toSubmissionError(res), { isSubmissionFailure: true, hash: res.hash })
    }

    invalidateAccountData(queryStore, networkConfig, network, [
      address,
      ...records.map(record => record.sponsor),
    ])

    return { hash: res.hash, status: "success" }
  } catch (err) {
    const error = toStellarError(err)
    // A 504 leaves the outcome unknown: keep the hash so the caller can poll.
    if (error?.code === "TX_TIMEOUT" && txHash)
      throw createStellarError("TX_TIMEOUT", error.message, { raw: err, hash: txHash })
    throw error ?? err
  }
}
