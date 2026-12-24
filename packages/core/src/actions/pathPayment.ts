import { Asset as StellarAsset, Operation, TransactionBuilder } from "@stellar/stellar-sdk"
// From the module itself, not the "../cache" index: that index also re-exports
// the React `useQuery`, which would pull `react` into the React-free
// `use-stellar/core` entry.
import {
  invalidateAccountData,
  invalidateOrderBooks,
  TRADING_ACCOUNT_DATA_KINDS,
  type InvalidatableStore,
} from "../cache/invalidation"
import { createStellarError, toStellarError } from "../errors"
import {
  DEFAULT_TRANSACTION_TIMEOUT,
  getHorizonServer,
  canSignTransactions,
  isIssuedAsset,
  isNativeAsset,
  assertCanSendAsset,
} from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { isValidMuxedContractAddress } from "../utils/muxedContract"
import { buildMemo } from "../utils/memo"
import { getWalletAdapter } from "../wallets"
import { assertWalletNetwork } from "../runtime/network"
import type {
  Asset,
  NetworkConfig,
  PathPaymentOptions,
  StellarError,
  StellarNetwork,
  SubmissionPhase,
  TransactionResult,
  WalletState,
} from "../types"

const SLIPPAGE_RESULT_CODES = ["op_under_dest_min", "op_over_source_max"] as const

export interface PathPaymentRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  /** Optional callback to track the submission phase. */
  onPhase?: (phase: SubmissionPhase) => void
}

function markPreflight<E extends object>(error: E): E {
  return Object.assign(error, { isPreflightError: true as const })
}

export function isPathPaymentPreflightError(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { isPreflightError?: boolean }).isPreflightError
  )
}

function toStellarAsset(asset: Asset, field: string): StellarAsset {
  if (isNativeAsset(asset)) return StellarAsset.native()
  if (isIssuedAsset(asset)) {
    if (!asset.code || !asset.issuer) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `usePathPayment: \`${field}\` needs both \`code\` and \`issuer\`.`
      )
    }
    return new StellarAsset(asset.code, asset.issuer)
  }

  throw createStellarError(
    "VALIDATION_ERROR",
    `usePathPayment: \`${field}\` is not a supported asset. Pass "XLM" or { code, issuer }.`
  )
}

function getOperationResultCodes(error: unknown): string[] {
  if (!error || typeof error !== "object" || !("response" in error)) return []
  const response = (error as { response?: unknown }).response
  if (!response || typeof response !== "object") return []
  const data = (response as { data?: unknown }).data
  if (!data || typeof data !== "object") return []
  const extras = (data as { extras?: unknown }).extras
  if (!extras || typeof extras !== "object") return []
  const resultCodes = (extras as { result_codes?: unknown }).result_codes
  if (!resultCodes || typeof resultCodes !== "object") return []
  const operations = (resultCodes as { operations?: unknown }).operations
  return Array.isArray(operations)
    ? operations.filter((operation): operation is string => typeof operation === "string")
    : []
}

function toPathPaymentError(error: unknown, mode: PathPaymentOptions["mode"]): StellarError {
  const slippage = SLIPPAGE_RESULT_CODES.find(code => getOperationResultCodes(error).includes(code))
  if (slippage) {
    const bound = mode === "strictSend" ? "destMin" : "sendMax"
    return createStellarError(
      "TRANSACTION_FAILED",
      `The rate moved past your slippage bound (${slippage}). ` +
        `Re-fetch the path with usePaymentPaths, recompute \`${bound}\`, and submit again.`,
      { raw: error }
    )
  }

  return (
    toStellarError(error) ??
    createStellarError("UNKNOWN", "An unknown error occurred", { raw: error })
  )
}

function assertValidOptions(options: PathPaymentOptions): void {
  if (!options || typeof options !== "object") {
    throw markPreflight(
      createStellarError("VALIDATION_ERROR", "usePathPayment: options are required.")
    )
  }
  if (!options.destination) {
    throw markPreflight(
      createStellarError("VALIDATION_ERROR", "usePathPayment: `destination` is required.")
    )
  }
  if (isValidMuxedContractAddress(options.destination)) {
    throw markPreflight(
      createStellarError(
        "VALIDATION_ERROR",
        "usePathPayment: a path payment cannot reach a muxed contract (W...) address. " +
          "Send it with useSendPayment or useTokenTransfer, which make a Stellar Asset Contract transfer."
      )
    )
  }

  if (options.mode === "strictSend") {
    if (!options.sendAmount) {
      throw markPreflight(
        createStellarError(
          "VALIDATION_ERROR",
          'usePathPayment: "strictSend" requires `sendAmount`.'
        )
      )
    }
    if (!options.destMin) {
      throw markPreflight(
        createStellarError(
          "VALIDATION_ERROR",
          'usePathPayment: "strictSend" requires `destMin`, the least the recipient will accept. ' +
            "There is no default - a permissive bound authorises the network to give the recipient nothing."
        )
      )
    }
    return
  }

  if (options.mode === "strictReceive") {
    if (!options.destAmount) {
      throw markPreflight(
        createStellarError(
          "VALIDATION_ERROR",
          'usePathPayment: "strictReceive" requires `destAmount`.'
        )
      )
    }
    if (!options.sendMax) {
      throw markPreflight(
        createStellarError(
          "VALIDATION_ERROR",
          'usePathPayment: "strictReceive" requires `sendMax`, the most you will spend. ' +
            "There is no default - an unbounded maximum authorises the network to spend everything."
        )
      )
    }
    return
  }

  throw markPreflight(
    createStellarError(
      "VALIDATION_ERROR",
      `usePathPayment: unknown mode ${JSON.stringify((options as { mode?: unknown }).mode)}. ` +
        'Use "strictSend" or "strictReceive".'
    )
  )
}

/** Builds, signs, submits, and invalidates cache for one bounded path payment. */
export async function pathPayment(
  runtime: PathPaymentRuntime,
  options: PathPaymentOptions
): Promise<TransactionResult> {
  const { network, networkConfig, wallet, queryStore, onPhase } = runtime

  if (!wallet.connected || !wallet.address) {
    throw markPreflight(
      createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
    )
  }
  if (!wallet.wallet) {
    throw markPreflight(
      createStellarError(
        "WALLET_NOT_CONNECTED",
        "No wallet adapter selected. Call connect() first."
      )
    )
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
  assertValidOptions(options)

  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const sourceAccount = await server.loadAccount(wallet.address)
    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)
    const sendAsset = toStellarAsset(options.sendAsset, "sendAsset")
    assertCanSendAsset(sourceAccount, isIssuedAsset(options.sendAsset) ? options.sendAsset : "XLM")
    const destAsset = toStellarAsset(options.destAsset, "destAsset")
    const path = (options.path ?? []).map((asset, index) => toStellarAsset(asset, `path[${index}]`))

    const operation =
      options.mode === "strictSend"
        ? Operation.pathPaymentStrictSend({
            destination: options.destination,
            sendAsset,
            sendAmount: options.sendAmount,
            destAsset,
            destMin: options.destMin,
            path,
          })
        : Operation.pathPaymentStrictReceive({
            destination: options.destination,
            sendAsset,
            sendMax: options.sendMax,
            destAsset,
            destAmount: options.destAmount,
            path,
          })

    const builder = new TransactionBuilder(sourceAccount, { fee, networkPassphrase }).addOperation(
      operation
    )
    if (options.memo) builder.addMemo(buildMemo(options.memo))
    const transaction = builder
      .setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()

    onPhase?.("signing")
    const adapter = getWalletAdapter(wallet.wallet)
    const signedXdr = await adapter.signTransaction(transaction.toXdr(), {
      address: wallet.address,
      network,
      networkPassphrase,
    })

    onPhase?.("submitting")
    const signed = TransactionBuilder.fromXdr(signedXdr, networkPassphrase)
    const response = await server.submitTransaction(signed)

    onPhase?.("confirming")

    const outcome: TransactionResult = {
      hash: response.hash,
      status: response.successful ? "success" : "failed",
      ledger: response.ledger,
      envelope: response.envelope_xdr,
    }

    // A path payment crosses offers, so the order books and both parties'
    // trades change along with their balances and history.
    invalidateAccountData(
      queryStore,
      networkConfig,
      network,
      [wallet.address, options.destination],
      TRADING_ACCOUNT_DATA_KINDS
    )
    invalidateOrderBooks(queryStore, networkConfig, network)
    return outcome
  } catch (error) {
    throw toPathPaymentError(error, options.mode)
  }
}
