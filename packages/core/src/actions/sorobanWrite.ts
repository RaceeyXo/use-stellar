import {
  rpc,
  Contract,
  TransactionBuilder,
  scValToNative,
  Account,
  Address,
  Operation,
  authorizeEntry,
  xdr,
} from "@stellar/stellar-sdk"
import { getHorizonServer, isBrowser } from "../utils"
import { getWalletAdapter } from "../wallets"
import { createStellarError } from "../errors"
import { isValidContractId } from "../queries/soroban"
import { offlineError, onlineManager } from "../runtime/onlineManager"
import { assertWalletNetwork, requireSorobanUrl } from "../runtime/network"
// From the module itself, not the "../cache" index, which re-exports the React `useQuery`.
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type { WalletAdapter } from "../wallets/types"
import type {
  AuthEntrySigner,
  NetworkConfig,
  SorobanInvokeOptions,
  StellarNetwork,
  WalletState,
  SubmissionPhase,
} from "../types"

/** Default poll budget, in milliseconds, before a submitted call surfaces `TX_TIMEOUT`. */
export const DEFAULT_SOROBAN_WRITE_TIMEOUT = 30000
/** Delay between `getTransaction` polls while the transaction is not yet in a ledger. */
export const SOROBAN_WRITE_POLL_INTERVAL = 2000
/**
 * Ledgers an authorization entry signed for another account stays valid, from
 * the simulation's latest ledger. About five minutes at five seconds a ledger:
 * long enough to collect the signatures, short enough that a leaked entry
 * cannot be replayed later.
 */
export const DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS = 60

/** The narrow view of the runtime {@link invokeContract} needs. */
export interface SorobanWriteRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  /** When given, the signer's account queries are invalidated after a successful call. */
  queryStore?: InvalidatableStore
  onPhase?: (phase: SubmissionPhase) => void
}

export interface SorobanWriteResult<T = unknown> {
  hash: string
  result: T
}

/**
 * Invokes a Soroban contract method that changes state: simulate → assemble →
 * sign → send → poll.
 *
 * Framework-neutral extraction of `useSorobanWrite`'s `invoke` callback, so the
 * React hook and the Vue composable share one implementation. Every failure is
 * thrown as a `StellarError`, with the same codes the hook always used:
 * - `VALIDATION_ERROR` outside a browser, `WALLET_NOT_CONNECTED`,
 *   `WRONG_NETWORK`, `NETWORK_ERROR` when offline, `WALLET_UNSUPPORTED`;
 * - `SIMULATION_FAILED` and `RESTORE_PREAMBLE_REQUIRED` from simulation;
 * - `TRANSACTION_FAILED` (with `.hash` when one exists) for a rejected send or
 *   an on-chain failure;
 * - `TX_TIMEOUT` with `.hash` when polling gives up — the transaction may still
 *   succeed, so the caller should treat it as pending.
 *
 * Errors from the wallet (a rejected signature) and the network are rethrown
 * as they come; the adapter maps them with `toStellarError`, which also tells a
 * deliberate abort apart from a failure.
 */
export async function invokeContract<T = unknown>(
  runtime: SorobanWriteRuntime,
  options: SorobanInvokeOptions
): Promise<SorobanWriteResult<T>> {
  const { network, networkConfig, wallet, queryStore, onPhase } = runtime

  if (!isBrowser()) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "Contract invocation is only available in the browser. " +
        'Move your component to a "use client" boundary in Next.js / Remix.'
    )
  }
  if (!wallet.connected || !wallet.address || !wallet.wallet) {
    throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
  }
  assertWalletNetwork(network, wallet)
  // Fail fast offline — a signed transaction is never queued for later.
  if (!onlineManager.isOnline()) throw offlineError()

  const {
    contractId,
    method,
    args = [],
    fee,
    timeout = DEFAULT_SOROBAN_WRITE_TIMEOUT,
    signAuthEntry,
    authEntryExpiryLedgers = DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS,
  } = options
  // The same check the read path (`simulateContractCall`) applies, before any network work.
  if (!isValidContractId(contractId)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
    )
  }
  if (!Number.isInteger(authEntryExpiryLedgers) || authEntryExpiryLedgers <= 0) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid authEntryExpiryLedgers ${JSON.stringify(authEntryExpiryLedgers)}. Pass a positive whole number of ledgers.`
    )
  }

  onPhase?.("building")
  const server = new rpc.Server(requireSorobanUrl(networkConfig))
  const horizon = getHorizonServer(networkConfig)

  const accountInfo = await horizon.loadAccount(wallet.address)
  const account = new Account(wallet.address, accountInfo.sequence)

  const contract = new Contract(contractId)

  // 1. Build initial tx for simulation
  const tx = new TransactionBuilder(account, {
    fee: fee || "100", // Inclusion fee
    networkPassphrase: networkConfig.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(Math.floor(timeout / 1000) || 30)
    .build()

  // 2. Simulate transaction
  let simResult = await server.simulateTransaction(tx)
  assertSimulationSuccess(simResult)

  const adapter = getWalletAdapter(wallet.wallet)
  if (!adapter) {
    throw createStellarError("WALLET_UNSUPPORTED", `Wallet adapter not found: ${wallet.wallet}`)
  }

  // 2b. Entries for accounts other than the source need their own signature.
  // A call with none takes the original path unchanged.
  let callTx = tx
  const source = wallet.address
  const authEntries = simResult.result?.auth ?? []
  if (authEntries.some(entry => foreignSigner(entry, source) !== null)) {
    const signedEntries = await signForeignEntries(authEntries, {
      source,
      validUntilLedgerSeq: simResult.latestLedger + authEntryExpiryLedgers,
      networkPassphrase: networkConfig.networkPassphrase,
      network: networkConfig.network,
      signAuthEntry,
      adapter,
    })
    const invocation = tx.operations[0] as Operation.InvokeHostFunction
    callTx = new TransactionBuilder(new Account(wallet.address, accountInfo.sequence), {
      fee: fee || "100",
      networkPassphrase: networkConfig.networkPassphrase,
    })
      .addOperation(Operation.invokeHostFunction({ func: invocation.func, auth: signedEntries }))
      .setTimeout(Math.floor(timeout / 1000) || 30)
      .build()
    // Signature verification changes the resources the call uses, so the
    // fee from the first simulation would be too low.
    simResult = await server.simulateTransaction(callTx)
    assertSimulationSuccess(simResult)
  }

  // 3. Assemble: applies footprint and merges the simulation's minResourceFee
  const assembledTx = rpc.assembleTransaction(callTx, simResult).build()

  // 4. Sign
  onPhase?.("signing")
  const signedXdr = await adapter.signTransaction(assembledTx.toXDR(), {
    address: wallet.address,
    network: networkConfig.network,
    networkPassphrase: networkConfig.networkPassphrase,
  })
  const signedTx = TransactionBuilder.fromXDR(signedXdr, networkConfig.networkPassphrase)

  // 5. Send & Poll
  onPhase?.("submitting")
  const sendResult = await server.sendTransaction(signedTx)

  if (sendResult.errorResult) {
    throw createStellarError(
      "TRANSACTION_FAILED",
      `Transaction submission failed: ${sendResult.errorResult.result().switch().name}`,
      { raw: sendResult, hash: sendResult.hash }
    )
  }

  const txHash = sendResult.hash
  const startTime = Date.now()
  let txStatus: rpc.Api.GetTransactionResponse
  onPhase?.("confirming")

  for (;;) {
    if (Date.now() - startTime > timeout) {
      throw createStellarError(
        "TX_TIMEOUT",
        `Transaction polling timed out after ${timeout}ms. The transaction may still ` +
          `succeed — poll ${txHash} to determine the outcome.`,
        { hash: txHash }
      )
    }

    txStatus = await server.getTransaction(txHash)

    // NOT_FOUND is how the RPC reports "not yet in a ledger"; there is no
    // PENDING member on this enum. Anything else is a settled outcome.
    if (txStatus.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
      break
    }

    await new Promise(resolve => setTimeout(resolve, SOROBAN_WRITE_POLL_INTERVAL))
  }

  if (txStatus.status === rpc.Api.GetTransactionStatus.FAILED) {
    throw createStellarError(
      "TRANSACTION_FAILED",
      `Transaction failed on-chain: ${txStatus.resultXdr}`,
      { raw: txStatus, hash: txHash }
    )
  }

  let decodedResult: unknown
  const returnValue = (txStatus as rpc.Api.GetSuccessfulTransactionResponse).returnValue

  if (returnValue) {
    try {
      decodedResult = scValToNative(returnValue)
    } catch {
      decodedResult = returnValue // Fallback to raw XDR
    }
  }

  // The call paid fees from the signer, and may have moved its balances.
  invalidateAccountData(queryStore, networkConfig, network, [wallet.address])

  return { hash: txHash, result: decodedResult as T }
}

function assertSimulationSuccess(
  simResult: rpc.Api.SimulateTransactionResponse
): asserts simResult is rpc.Api.SimulateTransactionSuccessResponse {
  if (rpc.Api.isSimulationError(simResult)) {
    throw createStellarError("SIMULATION_FAILED", simResult.error, { raw: simResult })
  }

  if (rpc.Api.isSimulationRestore(simResult)) {
    throw createStellarError("RESTORE_PREAMBLE_REQUIRED", undefined, { raw: simResult })
  }

  if (!rpc.Api.isSimulationSuccess(simResult)) {
    throw createStellarError("SIMULATION_FAILED", "Simulation failed for an unknown reason.", {
      raw: simResult,
    })
  }
}

/**
 * The address an entry needs a signature from, or `null` when the transaction
 * signature already covers it (source-account credentials, or the source's
 * own address).
 */
function foreignSigner(entry: xdr.SorobanAuthorizationEntry, source: string): string | null {
  const credentials = entry.credentials()
  if (credentials.switch() !== xdr.SorobanCredentialsType.sorobanCredentialsAddress()) return null
  const address = Address.fromScAddress(credentials.address().address()).toString()
  return address === source ? null : address
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Signs every entry that belongs to an account other than the source: first
 * through the `signAuthEntry` callback, then through the wallet. Throws one
 * error naming every account whose signature is still missing.
 */
async function signForeignEntries(
  entries: xdr.SorobanAuthorizationEntry[],
  context: {
    source: string
    validUntilLedgerSeq: number
    networkPassphrase: string
    network: StellarNetwork
    signAuthEntry?: AuthEntrySigner
    adapter: WalletAdapter
  }
): Promise<xdr.SorobanAuthorizationEntry[]> {
  const { source, validUntilLedgerSeq, networkPassphrase, network, adapter } = context
  const missing: string[] = []
  const signed: xdr.SorobanAuthorizationEntry[] = []

  for (const entry of entries) {
    const address = foreignSigner(entry, source)
    if (address === null) {
      signed.push(entry)
      continue
    }

    const fromCallback = await context.signAuthEntry?.({
      address,
      entry,
      validUntilLedgerSeq,
      networkPassphrase,
    })
    if (fromCallback) {
      signed.push(
        typeof fromCallback === "string"
          ? xdr.SorobanAuthorizationEntry.fromXDR(fromCallback, "base64")
          : fromCallback
      )
      continue
    }

    const walletSign = adapter.signAuthEntry
    if (walletSign && address.startsWith("G")) {
      let walletError: unknown
      try {
        signed.push(
          await authorizeEntry(
            entry,
            async preimage => {
              try {
                const signature = await walletSign(preimage.toXDR("base64"), {
                  address,
                  network,
                  networkPassphrase,
                })
                return { signature: base64ToBytes(signature), publicKey: address }
              } catch (error) {
                walletError = error
                throw error
              }
            },
            validUntilLedgerSeq,
            networkPassphrase
          )
        )
        continue
      } catch (error) {
        // A rejected prompt is the user's answer; a signature that does not
        // verify means the wallet does not hold this account's key.
        if (walletError) throw walletError
        void error
      }
    }

    missing.push(address)
  }

  if (missing.length > 0) {
    const error = createStellarError(
      "SIGNING_FAILED",
      `This contract call also needs a signature from ${missing.join(", ")}. ` +
        "Pass a signAuthEntry callback to invoke() that signs for " +
        (missing.length === 1 ? "that account." : "those accounts."),
      { raw: { missingSigners: missing } }
    )
    throw Object.assign(error, { missingSigners: missing })
  }

  return signed
}
