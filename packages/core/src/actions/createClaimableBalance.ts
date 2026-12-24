import {
  Asset as SdkAsset,
  Claimant,
  Operation,
  StrKey,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk"
import { assertWalletNetwork } from "../runtime/network"
import {
  getHorizonServer,
  DEFAULT_TRANSACTION_TIMEOUT,
  isNativeAsset,
  isIssuedAsset,
  canSignTransactions,
} from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  Asset,
  ClaimCondition,
  CreateClaimableBalanceClaimant,
  CreateClaimableBalanceOptions,
  CreateClaimableBalanceResult,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The network allows at most ten claimants on one claimable balance. */
export const MAX_CLAIMANTS = 10

export interface CreateClaimableBalanceRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore?: InvalidatableStore
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

function invalid(message: string): never {
  throw createStellarError("VALIDATION_ERROR", message)
}

function toSdkAsset(asset: Asset): SdkAsset {
  if (isNativeAsset(asset)) return SdkAsset.native()
  if (isIssuedAsset(asset)) return new SdkAsset(asset.code, asset.issuer)
  return invalid(`Unsupported asset: ${JSON.stringify(asset)}. Pass "XLM" or { code, issuer }.`)
}

function toSeconds(date: Date | string, index: number): number {
  const ms = date instanceof Date ? date.getTime() : Date.parse(date)
  if (!Number.isFinite(ms)) invalid(`Claimant ${index + 1} has an invalid date.`)
  return Math.floor(ms / 1000)
}

/**
 * Turns a condition into the network's predicate. A `before` date that has
 * already passed is refused: nobody could ever claim the balance.
 */
function toPredicate(condition: ClaimCondition, index: number): xdr.ClaimPredicate {
  switch (condition.type) {
    case "unconditional":
      return Claimant.predicateUnconditional()
    case "before": {
      const seconds = toSeconds(condition.date, index)
      if (seconds <= Math.floor(Date.now() / 1000)) {
        invalid(`Claimant ${index + 1} could never claim: the "before" date has already passed.`)
      }
      return Claimant.predicateBeforeAbsoluteTime(String(seconds))
    }
    case "after": {
      const seconds = toSeconds(condition.date, index)
      if (seconds < 0) invalid(`Claimant ${index + 1} has a date before 1970.`)
      return Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(String(seconds)))
    }
    default:
      return invalid(
        `Claimant ${index + 1} has an unknown condition ${JSON.stringify(condition)}. ` +
          'Use "unconditional", "before" or "after".'
      )
  }
}

function toClaimants(claimants: CreateClaimableBalanceClaimant[]): Claimant[] {
  if (!Array.isArray(claimants) || claimants.length === 0) {
    invalid("Add at least one claimant.")
  }
  if (claimants.length > MAX_CLAIMANTS) {
    invalid(
      `A claimable balance takes at most ${MAX_CLAIMANTS} claimants, not ${claimants.length}.`
    )
  }
  return claimants.map((claimant, index) => {
    if (!StrKey.isValidEd25519PublicKey(claimant?.destination ?? "")) {
      invalid(`Claimant ${index + 1} needs a valid G... account address.`)
    }
    return new Claimant(
      claimant.destination,
      toPredicate(claimant.condition ?? { type: "unconditional" }, index)
    )
  })
}

function isPositiveAmount(amount: string): boolean {
  return (
    typeof amount === "string" && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(amount) && /[1-9]/.test(amount)
  )
}

/**
 * Builds, signs and submits a transaction that locks funds in a claimable
 * balance. Each claimant can claim it later, under its own condition, even if
 * it has no account or trustline today.
 *
 * Applies the same checks as `sendPayment`: wallet connected, network match,
 * online, the shared fee resolver and `transactionTimeout`. A 504 throws
 * `TX_TIMEOUT` carrying the transaction hash.
 *
 * @returns the transaction result with `balanceId`, the ID Horizon gives the
 *          new balance.
 */
export async function createClaimableBalance(
  runtime: CreateClaimableBalanceRuntime,
  options: CreateClaimableBalanceOptions
): Promise<CreateClaimableBalanceResult> {
  const { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase } = runtime
  let txHash = ""
  try {
    if (!wallet.connected || !wallet.address || !wallet.wallet) {
      throw createStellarError(
        "WALLET_NOT_CONNECTED",
        "Wallet not connected. Call connect() first."
      )
    }
    if (!canSignTransactions()) {
      // Server rendering: browsers and React Native can sign, a server cannot.
      throw createStellarError(
        "VALIDATION_ERROR",
        "Transaction signing is only available in the browser or React Native. " +
          'Move your component to a "use client" boundary in Next.js / Remix.'
      )
    }
    assertWalletNetwork(network, wallet)
    // Fail fast offline: a signed transaction is never queued for later.
    if (!onlineManager.isOnline()) throw offlineError()

    onPhase?.("building")
    const asset = toSdkAsset(options.asset)
    if (!isPositiveAmount(options.amount)) invalid("Amount must be a positive number.")
    const claimants = toClaimants(options.claimants)

    const server = getHorizonServer(networkConfig)
    const account = await server.loadAccount(wallet.address)
    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)

    const tx = new TransactionBuilder(account, { fee, networkPassphrase })
      .addOperation(Operation.createClaimableBalance({ asset, amount: options.amount, claimants }))
      .setTimeout(transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()

    txHash = bytesToHex(tx.hash())
    // Derived from the source account, its sequence number and the operation
    // index: the same ID Horizon reports once the transaction lands.
    const balanceId = tx.getClaimableBalanceId(0)

    onPhase?.("signing")
    const adapter = getWalletAdapter(wallet.wallet)
    const signedXdr = await adapter.signTransaction(tx.toXdr(), {
      address: wallet.address,
      network,
      networkPassphrase,
    })
    const signed = TransactionBuilder.fromXdr(signedXdr, networkPassphrase)

    onPhase?.("submitting")
    const res = await server.submitTransaction(signed)
    onPhase?.("confirming")

    if (res.successful) {
      invalidateAccountData(queryStore, networkConfig, network, [
        wallet.address,
        ...options.claimants.map(c => c.destination),
      ])
    }
    return {
      hash: res.hash,
      status: res.successful ? "success" : "failed",
      ledger: res.ledger,
      balanceId,
    }
  } catch (caught) {
    const error = toStellarError(caught)
    if (error?.code === "TX_TIMEOUT" && txHash) {
      throw createStellarError("TX_TIMEOUT", error.message, { raw: caught, hash: txHash })
    }
    throw error ?? caught
  }
}
