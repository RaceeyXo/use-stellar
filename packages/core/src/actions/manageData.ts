import { TransactionBuilder, Operation } from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions, DEFAULT_TRANSACTION_TIMEOUT } from "../utils"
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
  ManageDataOptions,
  TransactionResult,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The protocol limit for a data entry name and for its value, in bytes. */
export const MAX_DATA_ENTRY_BYTES = 64

/** The narrow view of the runtime {@link manageData} needs. */
export interface ManageDataRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore?: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

function validate({ name, value }: ManageDataOptions): void {
  if (typeof name !== "string" || name.length === 0) {
    throw createStellarError("VALIDATION_ERROR", "A data entry name is required.")
  }
  const nameBytes = byteLength(name)
  if (nameBytes > MAX_DATA_ENTRY_BYTES) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Data entry name is ${nameBytes} bytes. The limit is ${MAX_DATA_ENTRY_BYTES} bytes.`
    )
  }
  if (value === null) return
  if (typeof value !== "string") {
    throw createStellarError("VALIDATION_ERROR", "A data entry value must be a string.")
  }
  const valueBytes = byteLength(value)
  if (valueBytes === 0) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "Data entry value is empty. Use removeData() to delete an entry."
    )
  }
  if (valueBytes > MAX_DATA_ENTRY_BYTES) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Data entry value is ${valueBytes} bytes. The limit is ${MAX_DATA_ENTRY_BYTES} bytes.`
    )
  }
}

/**
 * Sets, updates or removes one data entry on the connected account with a
 * `manageData` operation. `value: null` removes the entry.
 *
 * Applies the same checks as `sendPayment`: wallet connected, wallet on the
 * app's network, online, the shared fee resolver and `transactionTimeout`.
 * A 504 throws `TX_TIMEOUT` carrying the pre-computed hash.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a name or value over 64 bytes,
 *         `WALLET_NOT_CONNECTED`, `WRONG_NETWORK`, `NETWORK_ERROR` offline,
 *         and the mapped submission error (with `.hash`) when Horizon rejects it.
 */
export async function manageData(
  runtime: ManageDataRuntime,
  options: ManageDataOptions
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
  validate(options)

  let txHash = ""
  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const source = await server.loadAccount(wallet.address)
    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)

    const tx = new TransactionBuilder(source, { fee, networkPassphrase })
      .addOperation(Operation.manageData({ name: options.name, value: options.value }))
      .setTimeout(transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()

    txHash = bytesToHex(tx.hash())

    onPhase?.("signing")
    const adapter = getWalletAdapter(wallet.wallet)
    const signedXdr = await adapter.signTransaction(tx.toXdr(), {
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
      throw Object.assign(toSubmissionError(res), { hash: res.hash })
    }

    // The entry lives on the account, so useAccount must refetch to show it.
    invalidateAccountData(queryStore, networkConfig, network, [wallet.address])
    return { hash: res.hash, status: "success", ledger: res.ledger }
  } catch (caught) {
    const error = toStellarError(caught)
    if (error?.code === "TX_TIMEOUT" && txHash) {
      throw createStellarError("TX_TIMEOUT", error.message, { raw: caught, hash: txHash })
    }
    throw error ?? caught
  }
}
