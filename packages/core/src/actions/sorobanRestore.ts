import { Account, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk"
import { getHorizonServer } from "../utils"
import { createStellarError, isStellarError } from "../errors"
import { requireSorobanUrl } from "../runtime/network"
// From the module itself, not the "../cache" index, which re-exports the React `useQuery`.
import { invalidateAccountData } from "../cache/invalidation"
import {
  DEFAULT_SOROBAN_WRITE_TIMEOUT,
  assertSorobanWriteReady,
  requireAdapter,
  signSendAndPoll,
  type SorobanWriteRuntime,
} from "./sorobanWrite"
import type { SorobanRestoreOptions, TransactionResult } from "../types"

/** The restore footprint and fee the simulation attached to the error. */
function restorePreambleOf(
  error: unknown
): rpc.Api.SimulateTransactionRestoreResponse["restorePreamble"] {
  const preamble =
    isStellarError(error) && error.code === "RESTORE_PREAMBLE_REQUIRED"
      ? (error.raw as Partial<rpc.Api.SimulateTransactionRestoreResponse> | undefined)
          ?.restorePreamble
      : undefined
  if (!preamble?.transactionData || !/^\d+$/.test(String(preamble.minResourceFee))) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "restore() needs the RESTORE_PREAMBLE_REQUIRED error that invoke() threw, with its `raw` simulation response."
    )
  }
  return preamble
}

/**
 * Restores the archived ledger entries a contract call needs, using the
 * footprint and fee in the `RESTORE_PREAMBLE_REQUIRED` error thrown by
 * `invokeContract`.
 *
 * Restoring is its own transaction, with its own signature and fee, so it is
 * never done automatically. Once it resolves, make the original call again.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for any other error or a malformed
 *         `fee`; otherwise the same codes as `invokeContract`: the wallet,
 *         network and offline guards, `TRANSACTION_FAILED`, and `TX_TIMEOUT`
 *         with `.hash`. Wallet and network errors are rethrown as they come.
 */
export async function restoreContractData(
  runtime: SorobanWriteRuntime,
  error: unknown,
  options: SorobanRestoreOptions = {}
): Promise<TransactionResult> {
  const { network, networkConfig, queryStore, onPhase } = runtime
  const { address, walletType } = assertSorobanWriteReady(runtime)

  const preamble = restorePreambleOf(error)
  const { fee = "100", timeout = DEFAULT_SOROBAN_WRITE_TIMEOUT } = options
  if (!/^[1-9]\d*$/.test(fee)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid fee ${JSON.stringify(fee)}. Pass a positive integer string of stroops, e.g. "10000".`
    )
  }

  onPhase?.("building")
  const adapter = requireAdapter(walletType)
  const server = new rpc.Server(requireSorobanUrl(networkConfig))
  const { sequence } = await getHorizonServer(networkConfig).loadAccount(address)

  const tx = new TransactionBuilder(new Account(address, sequence), {
    fee, // Inclusion fee; build() adds the resource fee from the Soroban data.
    networkPassphrase: networkConfig.networkPassphrase,
  })
    .setSorobanData(preamble.transactionData.setResourceFee(preamble.minResourceFee).build())
    .addOperation(Operation.restoreFootprint({}))
    .setTimeout(Math.floor(timeout / 1000) || 30)
    .build()

  const { hash, response } = await signSendAndPoll(tx, {
    server,
    adapter,
    address,
    networkConfig,
    timeout,
    onPhase,
  })

  // The restore paid its fee from the signer.
  invalidateAccountData(queryStore, networkConfig, network, [address])

  return { hash, status: "success", ledger: response.ledger }
}
