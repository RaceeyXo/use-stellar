import { TransactionBuilder } from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions, DEFAULT_TRANSACTION_TIMEOUT } from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { buildMemo } from "../utils/memo"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
import { assertWalletNetwork } from "../runtime/network"
import { offlineError, onlineManager } from "../runtime/onlineManager"
// From the modules themselves, not the "../cache" index, which re-exports the React `useQuery`.
import {
  invalidateAccountData,
  TRADING_ACCOUNT_DATA_KINDS,
  type InvalidatableStore,
} from "../cache/invalidation"
import { liquidityPoolKey } from "../cache/keys"
import type {
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  SubmitOperationsOptions,
  TransactionResult,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The protocol's limit on operations in one transaction. */
export const MAX_OPERATIONS_PER_TRANSACTION = 100

/** The narrow view of the runtime {@link submitOperations} needs. */
export interface SubmitOperationsRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  /** When given, the accounts the operations touch are invalidated on success. */
  queryStore?: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

interface ResultCodes {
  transaction?: string
  operations?: string[]
}

/** Horizon's result codes, from a rejected request or an unsuccessful response. */
function resultCodesOf(value: unknown): ResultCodes | undefined {
  type WithCodes = { extras?: { result_codes?: ResultCodes } }
  const source = value as (WithCodes & { response?: { data?: WithCodes } }) | null | undefined
  return source?.response?.data?.extras?.result_codes ?? source?.extras?.result_codes
}

/**
 * An error naming the first operation that failed, or `null` when the failure
 * is not about one operation (a bad sequence number, for example).
 */
function toOperationError(raw: unknown, hash: string) {
  const codes = resultCodesOf(raw)
  const operationIndex = codes?.operations?.findIndex(code => code !== "op_success") ?? -1
  const operationCode = codes?.operations?.[operationIndex]
  if (operationCode === undefined) return null

  // Classified from this operation's own code, so `code` and the index agree.
  const mapped = toSubmissionError({
    hash,
    extras: { result_codes: { transaction: codes?.transaction, operations: [operationCode] } },
  })
  return Object.assign(
    createStellarError(
      mapped.code,
      `Operation ${operationIndex} failed with ${operationCode}. No operation was applied. ${mapped.message}`,
      { raw, hash }
    ),
    { operationIndex, operationCode }
  )
}

/**
 * Sends 1 to 100 SDK operations in one transaction, with one signature. Either
 * all of them succeed or none do.
 *
 * Applies the same checks as `sendPayment`: wallet connected, wallet on the
 * app's network, online, the shared fee resolver and `transactionTimeout`. The
 * fee is a rate per operation, so the total bid is that rate times the number
 * of operations.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for 0 or more than 100 operations,
 *         `WALLET_NOT_CONNECTED`, `WRONG_NETWORK`, `NETWORK_ERROR` offline,
 *         `TX_TIMEOUT` with `.hash` on a 504, and the mapped submission error.
 *         When one operation failed, the error also carries `operationIndex`
 *         (from 0) and `operationCode`.
 */
export async function submitOperations(
  runtime: SubmitOperationsRuntime,
  { operations, memo, ...feeOptions }: SubmitOperationsOptions
): Promise<TransactionResult> {
  const { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase } = runtime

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

  const count = Array.isArray(operations) ? operations.length : 0
  if (count < 1 || count > MAX_OPERATIONS_PER_TRANSACTION) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `A transaction needs 1 to ${MAX_OPERATIONS_PER_TRANSACTION} operations, got ${count}.`
    )
  }

  let txHash = ""
  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const source = await server.loadAccount(wallet.address)
    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), feeOptions)

    const builder = new TransactionBuilder(source, { fee, networkPassphrase })
    for (const operation of operations) builder.addOperation(operation)
    if (memo) builder.addMemo(buildMemo(memo))
    const tx = builder.setTimeout(transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT).build()

    // Computed before signing so a 504 can still be tracked by hash.
    txHash = bytesToHex(tx.hash())

    onPhase?.("signing")
    const signedXdr = await getWalletAdapter(wallet.wallet).signTransaction(tx.toXdr(), {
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
      throw toOperationError(res, res.hash) ?? toSubmissionError(res)
    }

    // Any operation may move balances or offers, of the signer or the other side.
    const touched: (string | undefined)[] = [wallet.address]
    for (const operation of tx.operations) {
      touched.push(operation.source)
      if ("destination" in operation) touched.push(operation.destination)
      if ("liquidityPoolId" in operation) {
        queryStore?.invalidate(
          liquidityPoolKey(networkConfig.horizonUrl, network, operation.liquidityPoolId)
        )
      }
    }
    invalidateAccountData(queryStore, networkConfig, network, touched, TRADING_ACCOUNT_DATA_KINDS)

    return { hash: res.hash, status: "success", ledger: res.ledger }
  } catch (caught) {
    const operationError = toOperationError(caught, txHash)
    if (operationError) throw operationError

    const error = toStellarError(caught)
    if (error?.code === "TX_TIMEOUT" && txHash) {
      throw createStellarError("TX_TIMEOUT", error.message, { raw: caught, hash: txHash })
    }
    throw error ?? caught
  }
}
