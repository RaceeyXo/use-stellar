import { TransactionBuilder, Operation, Asset as StellarAsset } from "@stellar/stellar-sdk"
import {
  getHorizonServer,
  canSignTransactions,
  isIssuedAsset,
  DEFAULT_TRANSACTION_TIMEOUT,
} from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
// From the module itself, not the "../cache" index: that index also re-exports
// the React `useQuery`, which would pull `react` into the React-free
// `use-stellar/core` entry.
import { assertWalletNetwork } from "../runtime/network"
import { offlineError, onlineManager } from "../runtime/onlineManager"
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  RemoveTrustlineOptions,
  TransactionResult,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The narrow view of the runtime {@link removeTrustline} needs. */
export interface RemoveTrustlineRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  /** Optional callback to track the submission phase. */
  onPhase?: (phase: SubmissionPhase) => void
}

/**
 * Thrown by {@link removeTrustline} when the request is cancelled. See
 * {@link ../actions/sendPayment.SendPaymentAbortedError} for the rationale.
 */
export class RemoveTrustlineAbortedError extends Error {
  constructor() {
    super("Request was cancelled")
    this.name = "RemoveTrustlineAbortedError"
    Object.setPrototypeOf(this, RemoveTrustlineAbortedError.prototype)
  }
}

function markPreflight<E extends object>(error: E): E {
  return Object.assign(error, { isPreflightError: true as const })
}

/**
 * True for an error thrown by one of {@link removeTrustline}'s pre-flight
 * guards (wallet, environment, network, asset, offline), thrown before the
 * account is read.
 */
export function isPreflightError(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { isPreflightError?: boolean }).isPreflightError
  )
}

interface HorizonTrustlineBalance {
  asset_type: string
  asset_code?: string
  asset_issuer?: string
  balance: string
  buying_liabilities?: string
  selling_liabilities?: string
}

const isZero = (amount: string | undefined): boolean => !amount || Number(amount) === 0

/**
 * Removes a trustline by submitting a `changeTrust` operation with a limit of
 * `0`. The account is read first, so a trustline that still holds a balance,
 * or that is committed to open offers, is refused before the wallet opens.
 *
 * - No trustline for the asset: throws `NO_TRUSTLINE`, without signing.
 * - A non-zero balance or open buying/selling liabilities: throws
 *   `VALIDATION_ERROR` with a message that says which, without signing.
 * - A 504 throws `TX_TIMEOUT` with the pre-computed transaction hash.
 *
 * The account cache is refreshed after a successful removal.
 *
 * @throws {StellarError | RemoveTrustlineAbortedError} on any non-success path.
 */
export async function removeTrustline(
  runtime: RemoveTrustlineRuntime,
  options: RemoveTrustlineOptions
): Promise<TransactionResult> {
  const { network, networkConfig, wallet, queryStore, onPhase } = runtime

  if (!wallet.connected || !wallet.address) {
    throw markPreflight(
      createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
    )
  }
  if (!wallet.wallet) {
    throw markPreflight(createStellarError("WALLET_NOT_CONNECTED", "No wallet adapter selected."))
  }

  if (!canSignTransactions()) {
    throw markPreflight(
      createStellarError(
        "VALIDATION_ERROR",
        "Transaction signing is only available in the browser or React Native. " +
          'Move your component to a "use client" boundary in Next.js / Remix.'
      )
    )
  }

  try {
    assertWalletNetwork(network, wallet)
  } catch (error) {
    throw markPreflight(error as Error)
  }

  if (!isIssuedAsset(options.asset)) {
    throw markPreflight(
      createStellarError(
        "VALIDATION_ERROR",
        "Invalid asset. Only issued assets have trustlines; XLM cannot be removed."
      )
    )
  }

  // Fail fast offline — a signed transaction is never queued for later.
  if (!onlineManager.isOnline()) throw markPreflight(offlineError())

  const { code, issuer } = options.asset
  let txHash = ""

  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const sourceAcc = await server.loadAccount(wallet.address)

    const balances = (sourceAcc as unknown as { balances?: HorizonTrustlineBalance[] }).balances
    const line = balances?.find(
      b => b.asset_type !== "native" && b.asset_code === code && b.asset_issuer === issuer
    )

    if (!line) {
      throw createStellarError(
        "NO_TRUSTLINE",
        `This account has no trustline for ${code}, so there is nothing to remove.`
      )
    }
    if (!isZero(line.balance)) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `This account still holds ${line.balance} ${code}. Send or sell it before removing the trustline.`
      )
    }
    if (!isZero(line.selling_liabilities)) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `${line.selling_liabilities} ${code} is committed to open offers selling it. Cancel those offers before removing the trustline.`
      )
    }
    if (!isZero(line.buying_liabilities)) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `Open offers are buying ${line.buying_liabilities} ${code}. Cancel those offers before removing the trustline.`
      )
    }

    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)

    const tx = new TransactionBuilder(sourceAcc, { fee, networkPassphrase })
      .addOperation(Operation.changeTrust({ asset: new StellarAsset(code, issuer), limit: "0" }))
      .setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()

    // Computed before submission so a 504 can still report it.
    txHash = bytesToHex(tx.hash())

    onPhase?.("signing")
    const signedTxXdr = await getWalletAdapter(wallet.wallet).signTransaction(tx.toXdr(), {
      address: wallet.address,
      network,
      networkPassphrase,
    })

    onPhase?.("submitting")
    const signed = TransactionBuilder.fromXdr(signedTxXdr, networkPassphrase)
    const res = await server.submitTransaction(signed)

    onPhase?.("confirming")

    if (!res.successful) {
      const submissionError = toSubmissionError(res)
      Object.assign(submissionError, { isSubmissionFailure: true, hash: res.hash })
      throw submissionError
    }

    invalidateAccountData(queryStore, networkConfig, network, [wallet.address])

    return { hash: res.hash, status: "success" }
  } catch (err) {
    const stellarError = toStellarError(err)
    if (!stellarError) throw new RemoveTrustlineAbortedError()
    if (stellarError.code === "TX_TIMEOUT") throw Object.assign(stellarError, { hash: txHash })
    throw stellarError
  }
}
