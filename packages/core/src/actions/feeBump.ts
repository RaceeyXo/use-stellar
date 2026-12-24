import { TransactionBuilder, FeeBumpTransaction, BASE_FEE } from "@stellar/stellar-sdk"
import type { Transaction } from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions } from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
// From the module itself, not the "../cache" index: that index also re-exports
// the React `useQuery`, which would pull `react` into the React-free
// `use-stellar/core` entry.
import { assertWalletNetwork } from "../runtime/network"
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  FeeBumpOptions,
  FeeBumpResult,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The narrow view of the runtime {@link feeBump} needs. */
export interface FeeBumpRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore?: InvalidatableStore
  /**
   * Accepted for parity with the other actions. A fee bump has no time bounds
   * of its own: it lives as long as the inner transaction does, so an inner
   * transaction that has already expired is refused instead.
   */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

function parseInner(innerXdr: string, networkPassphrase: string): Transaction {
  let parsed: Transaction | FeeBumpTransaction
  try {
    parsed = TransactionBuilder.fromXdr(innerXdr, networkPassphrase)
  } catch (cause) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "innerXdr is not a valid transaction envelope. Pass the signed transaction as base64 XDR.",
      { raw: cause }
    )
  }
  if (parsed instanceof FeeBumpTransaction) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "innerXdr is already a fee-bump transaction. Pass the inner transaction instead."
    )
  }
  if (parsed.signatures.length === 0) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "The inner transaction is not signed. Its source account must sign it before it can be wrapped."
    )
  }
  const maxTime = Number(parsed.timeBounds?.maxTime ?? 0)
  if (maxTime > 0 && maxTime <= Math.floor(Date.now() / 1000)) {
    throw createStellarError(
      "TX_EXPIRED",
      "The inner transaction's time bounds have passed. Build and sign it again."
    )
  }
  return parsed
}

/**
 * The inner transaction's inclusion fee per operation. A Soroban transaction's
 * fee also carries a resource fee, which the fee-bump rule does not count.
 */
export function innerFeeRate(inner: Transaction): bigint {
  const envelope = inner.toEnvelope()
  let resourceFee = BigInt(0)
  if (envelope.type === "envelopeTypeTx") {
    const ext = envelope.v1.tx.ext
    if (ext.type === "sorobanData") resourceFee = BigInt(ext.sorobanData.resourceFee)
  }
  return (BigInt(inner.fee) - resourceFee) / BigInt(inner.operations.length)
}

/**
 * Wraps an already signed transaction in a fee-bump transaction paid by the
 * connected wallet, signs it, and submits it.
 *
 * Applies the same checks as `sendPayment`: wallet connected, wallet on the
 * app's network, online, and the shared fee resolver. The new fee rate must
 * be at least the inner transaction's rate and the network minimum
 * (`BASE_FEE`); a lower one throws `FEE_TOO_LOW` before the wallet is asked to
 * sign. Unsigned or malformed XDR throws `VALIDATION_ERROR`, also before
 * signing. A 504 throws `TX_TIMEOUT` with the outer `.hash` and `.innerHash`.
 */
export async function feeBump(
  runtime: FeeBumpRuntime,
  options: FeeBumpOptions
): Promise<FeeBumpResult> {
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

  const { networkPassphrase } = networkConfig
  const inner = parseInner(options.innerXdr, networkPassphrase)
  const innerHash = bytesToHex(inner.hash())
  let outerHash = ""

  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const fee = await resolveFee(asFeeSource(server), options)

    const minimum = [innerFeeRate(inner), BigInt(BASE_FEE)].reduce((a, b) => (a > b ? a : b))
    if (BigInt(fee) < minimum) {
      throw createStellarError(
        "FEE_TOO_LOW",
        `A fee-bump rate of ${fee} stroops is too low. It must be at least ${minimum} ` +
          "stroops per operation: the inner transaction's rate and the network minimum."
      )
    }

    const bump = TransactionBuilder.buildFeeBumpTransaction(
      wallet.address,
      fee,
      inner,
      networkPassphrase
    )
    outerHash = bytesToHex(bump.hash())

    onPhase?.("signing")
    const adapter = getWalletAdapter(wallet.wallet)
    const signedXdr = await adapter.signTransaction(bump.toXdr(), {
      address: wallet.address,
      network,
      networkPassphrase,
    })

    onPhase?.("submitting")
    const res = await server.submitTransaction(
      TransactionBuilder.fromXdr(signedXdr, networkPassphrase)
    )
    onPhase?.("confirming")

    if (!res.successful) {
      throw Object.assign(toSubmissionError(res), { hash: res.hash, innerHash })
    }

    // The fee payer's balance and the inner source's sequence both changed.
    invalidateAccountData(queryStore, networkConfig, network, [wallet.address, inner.source])
    return { hash: res.hash, innerHash, status: "success" }
  } catch (caught) {
    const error = toStellarError(caught)
    if (error?.code === "TX_TIMEOUT" && outerHash) {
      throw Object.assign(
        createStellarError("TX_TIMEOUT", error.message, { raw: caught, hash: outerHash }),
        { innerHash }
      )
    }
    throw error ?? caught
  }
}
