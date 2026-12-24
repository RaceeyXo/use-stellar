import { Operation, StrKey, TransactionBuilder, type xdr } from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions, DEFAULT_TRANSACTION_TIMEOUT } from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { assertWalletNetwork } from "../runtime/network"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
// From the module itself, not the "../cache" index, which re-exports the React `useQuery`.
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  NetworkConfig,
  SetOptionsOptions,
  SignerChange,
  StellarNetwork,
  SubmissionPhase,
  TransactionResult,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

/** The narrow view of the runtime {@link setOptions} needs. */
export interface SetOptionsRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  /** When given, the account is invalidated after a successful submission. */
  queryStore?: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

/** An account's signing setup, as it is now or as a change would leave it. */
export interface AccountSigningState {
  masterWeight: number
  /** Every signer other than the master key, by key. */
  signers: Record<string, number>
  thresholds: { low: number; medium: number; high: number }
}

/**
 * Marks a submission Horizon rejected (`successful: false`). The error carries
 * `.hash`, the same contract as `sendPayment`.
 */
export function isSetOptionsSubmissionFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    (error as { isSubmissionFailure?: boolean }).isSubmissionFailure
  )
}

const HOME_DOMAIN_MAX_BYTES = 32

/** UTF-8 byte length, without `TextEncoder`, which not every runtime has. */
function utf8Length(text: string): number {
  let bytes = 0
  for (const char of text) {
    const code = char.codePointAt(0) as number
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  return bytes
}

function invalid(message: string): never {
  throw createStellarError("VALIDATION_ERROR", message)
}

function checkWeight(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    invalid(`${name} must be a whole number from 0 to 255, got ${value}.`)
  }
}

function tryDecode(decode: () => Uint8Array): Uint8Array | null {
  try {
    return decode()
  } catch {
    return null
  }
}

/** One `setOptions` operation per signer change; each branch picks its own SDK overload. */
function signerOperation(change: SignerChange): xdr.Operation {
  const { key, weight } = change
  if (StrKey.isValidEd25519PublicKey(key)) {
    return Operation.setOptions({ signer: { ed25519PublicKey: key, weight } })
  }
  const preAuthTx = tryDecode(() => StrKey.decodePreAuthTx(key))
  if (preAuthTx) return Operation.setOptions({ signer: { preAuthTx, weight } })
  const sha256Hash = tryDecode(() => StrKey.decodeSha256Hash(key))
  if (sha256Hash) return Operation.setOptions({ signer: { sha256Hash, weight } })
  return invalid(
    `Unsupported signer key "${key}". Pass a G... public key, a T... pre-authorized ` +
      "transaction or an X... SHA-256 hash."
  )
}

/**
 * Checks the options and builds one `setOptions` operation for the master
 * weight, thresholds and home domain, plus one per signer change, since the
 * protocol allows one signer per operation.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for an out-of-range weight, a
 *         home domain over 32 bytes, an unsupported or repeated signer key, the
 *         account's own key as a signer, or no change at all.
 */
export function buildSetOptionsOperations(
  account: string,
  options: SetOptionsOptions
): xdr.Operation[] {
  const { signers = [], masterWeight, thresholds = {}, homeDomain } = options
  const operations: xdr.Operation[] = []

  if (masterWeight !== undefined) checkWeight(masterWeight, "masterWeight")
  if (thresholds.low !== undefined) checkWeight(thresholds.low, "thresholds.low")
  if (thresholds.medium !== undefined) checkWeight(thresholds.medium, "thresholds.medium")
  if (thresholds.high !== undefined) checkWeight(thresholds.high, "thresholds.high")
  if (homeDomain !== undefined && utf8Length(homeDomain) > HOME_DOMAIN_MAX_BYTES) {
    invalid(`homeDomain must be at most ${HOME_DOMAIN_MAX_BYTES} bytes.`)
  }

  const accountOptions = {
    ...(masterWeight !== undefined && { masterWeight }),
    ...(thresholds.low !== undefined && { lowThreshold: thresholds.low }),
    ...(thresholds.medium !== undefined && { medThreshold: thresholds.medium }),
    ...(thresholds.high !== undefined && { highThreshold: thresholds.high }),
    ...(homeDomain !== undefined && { homeDomain }),
  }
  if (Object.keys(accountOptions).length > 0) operations.push(Operation.setOptions(accountOptions))

  const seen = new Set<string>()
  for (const change of signers) {
    checkWeight(change.weight, `The weight of signer ${change.key}`)
    if (change.key === account) {
      invalid("The account's own key is not a signer. Change it with masterWeight instead.")
    }
    if (seen.has(change.key)) invalid(`Signer ${change.key} is listed more than once.`)
    seen.add(change.key)
    operations.push(signerOperation(change))
  }

  if (operations.length === 0) {
    invalid("Nothing to change. Pass signers, masterWeight, thresholds or homeDomain.")
  }
  return operations
}

/** Reads the signing setup from a Horizon account record. */
export function toAccountSigningState(
  account: string,
  record: {
    signers?: { key: string; weight: number }[]
    thresholds?: { low_threshold?: number; med_threshold?: number; high_threshold?: number }
  }
): AccountSigningState {
  let masterWeight = 0
  const signers: Record<string, number> = {}
  for (const signer of record.signers ?? []) {
    if (signer.key === account) masterWeight = signer.weight
    else signers[signer.key] = signer.weight
  }
  return {
    masterWeight,
    signers,
    thresholds: {
      low: record.thresholds?.low_threshold ?? 0,
      medium: record.thresholds?.med_threshold ?? 0,
      high: record.thresholds?.high_threshold ?? 0,
    },
  }
}

/** The signing setup the options would leave. A signer at weight 0 is removed. */
export function applySetOptions(
  state: AccountSigningState,
  options: SetOptionsOptions
): AccountSigningState {
  const signers = { ...state.signers }
  for (const { key, weight } of options.signers ?? []) {
    if (weight === 0) delete signers[key]
    else signers[key] = weight
  }
  return {
    masterWeight: options.masterWeight ?? state.masterWeight,
    signers,
    thresholds: {
      low: options.thresholds?.low ?? state.thresholds.low,
      medium: options.thresholds?.medium ?? state.thresholds.medium,
      high: options.thresholds?.high ?? state.thresholds.high,
    },
  }
}

/**
 * True when the signers that can sign at will, the master key and `G...`
 * keys, together still reach the high threshold, so the account can change
 * its signers again. Pre-authorized transactions and hash signers are not
 * counted: one is used up when it signs, the other signs for whoever learns
 * the preimage.
 */
export function canReachHighThreshold(state: AccountSigningState): boolean {
  const weight = Object.entries(state.signers).reduce(
    (total, [key, value]) => (StrKey.isValidEd25519PublicKey(key) ? total + value : total),
    state.masterWeight
  )
  return weight > 0 && weight >= state.thresholds.high
}

/**
 * Builds, signs, and submits a transaction that changes the connected
 * account's signers, thresholds, master weight or home domain.
 *
 * Before the wallet opens, the account's state after the change is worked out
 * from its current signers. A change that leaves too little signer weight to
 * reach the high threshold would lock the account forever, so it is refused
 * unless `allowLockout` is `true`.
 *
 * @throws {StellarError} on every non-success path: `WALLET_NOT_CONNECTED`,
 *         `VALIDATION_ERROR` (bad options, a lockout, or not in a browser),
 *         `WRONG_NETWORK`, `NETWORK_ERROR` when offline, a mapped submission
 *         error (marked, see {@link isSetOptionsSubmissionFailure}), or
 *         `TX_TIMEOUT` carrying the hash on a 504. An abort rethrows the
 *         original error.
 */
export async function setOptions(
  runtime: SetOptionsRuntime,
  options: SetOptionsOptions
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

  const operations = buildSetOptionsOperations(wallet.address, options)

  let txHash = ""
  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const sourceAcc = await server.loadAccount(wallet.address)

    if (!options.allowLockout) {
      const after = applySetOptions(toAccountSigningState(wallet.address, sourceAcc), options)
      if (!canReachHighThreshold(after)) {
        throw createStellarError(
          "VALIDATION_ERROR",
          "This change would lock the account: its remaining signers could not reach the high " +
            `threshold of ${after.thresholds.high}, so it could never change its signers again. ` +
            "Pass allowLockout: true only if that is what you want."
        )
      }
    }

    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)

    const builder = new TransactionBuilder(sourceAcc, { fee, networkPassphrase })
    for (const operation of operations) builder.addOperation(operation)
    const tx = builder.setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT).build()

    // Computed before signing so a 504 can still be tracked by hash.
    txHash = bytesToHex(tx.hash())

    const adapter = getWalletAdapter(wallet.wallet)
    onPhase?.("signing")
    const signedXdr = await adapter.signTransaction(tx.toXdr(), {
      address: wallet.address,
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

    // Signers and thresholds are part of the account record.
    invalidateAccountData(queryStore, networkConfig, network, [wallet.address])

    return { hash: res.hash, status: "success" }
  } catch (err) {
    const error = toStellarError(err)
    // A 504 leaves the outcome unknown: keep the hash so the caller can poll.
    if (error?.code === "TX_TIMEOUT" && txHash)
      throw createStellarError("TX_TIMEOUT", error.message, { raw: err, hash: txHash })
    throw error ?? err
  }
}
