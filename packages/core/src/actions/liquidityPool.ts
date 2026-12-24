import {
  Asset as StellarAsset,
  LiquidityPoolAsset,
  LiquidityPoolFeeV18,
  Operation,
  TransactionBuilder,
  getLiquidityPoolId as sdkLiquidityPoolId,
  type xdr,
} from "@stellar/stellar-sdk"
import {
  getHorizonServer,
  canSignTransactions,
  isIssuedAsset,
  isNativeAsset,
  DEFAULT_TRANSACTION_TIMEOUT,
} from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { assertWalletNetwork } from "../runtime/network"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError, toSubmissionError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
// From the module itself, not the "../cache" index, which re-exports the React `useQuery`.
import { liquidityPoolKey } from "../cache/keys"
import { invalidateAccountData, type InvalidatableStore } from "../cache/invalidation"
import type {
  FeeOptions,
  LiquidityPoolPair,
  NetworkConfig,
  StellarNetwork,
  TransactionResult,
  WalletState,
  SubmissionPhase,
} from "../types"
import { bytesToHex } from "../utils/bytes"

export interface LiquidityPoolDepositOptions extends FeeOptions {
  poolId: string
  maxAmountA: string
  maxAmountB: string
  minPrice: string | { n: number; d: number }
  maxPrice: string | { n: number; d: number }
}

export interface LiquidityPoolWithdrawOptions extends FeeOptions {
  poolId: string
  amount: string
  minAmountA: string
  minAmountB: string
}

function toPoolMember(asset: LiquidityPoolPair["assetA"]): StellarAsset {
  if (isNativeAsset(asset)) return StellarAsset.native()
  if (isIssuedAsset(asset)) return new StellarAsset(asset.code, asset.issuer)
  throw createStellarError(
    "VALIDATION_ERROR",
    `Unsupported pool asset: ${JSON.stringify(asset)}. Pass "XLM" or { code, issuer }.`
  )
}

/**
 * The SDK pool share asset for a pair. The two assets are sorted the way the
 * protocol requires, so callers can pass them in either order.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for an unsupported asset, a pair of
 *         the same asset twice, or a fee other than 30 basis points.
 */
export function toLiquidityPoolAsset({
  assetA,
  assetB,
  fee = LiquidityPoolFeeV18,
}: LiquidityPoolPair): LiquidityPoolAsset {
  const a = toPoolMember(assetA)
  const b = toPoolMember(assetB)
  const order = StellarAsset.compare(a, b)
  if (order === 0) {
    throw createStellarError("VALIDATION_ERROR", "A liquidity pool needs two different assets.")
  }
  if (fee !== LiquidityPoolFeeV18) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Liquidity pools only support a fee of ${LiquidityPoolFeeV18} basis points.`
    )
  }
  const [first, second] = order < 0 ? [a, b] : [b, a]
  return new LiquidityPoolAsset(first, second, fee)
}

/**
 * The hex id of the constant product pool for two assets, the same for
 * either order.
 *
 * @example
 * getLiquidityPoolId({ assetA: "XLM", assetB: { code: "USDC", issuer: "G..." } })
 */
export function getLiquidityPoolId(pair: LiquidityPoolPair): string {
  const poolAsset = toLiquidityPoolAsset(pair)
  return bytesToHex(sdkLiquidityPoolId("constant_product", poolAsset.getLiquidityPoolParameters()))
}

/** The narrow view of the runtime the liquidity pool actions need. */
export interface LiquidityPoolRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  /** When given, the source account and the pool are invalidated after a successful submission. */
  queryStore?: InvalidatableStore
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

/**
 * Marks a submission Horizon rejected (`successful: false`). The error carries
 * `.hash`, so an adapter can record a `status: "failed"` result before
 * surfacing the error — the same contract as `sendPayment`.
 */
export function isLiquidityPoolSubmissionFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    (error as { isSubmissionFailure?: boolean }).isSubmissionFailure
  )
}

/**
 * True when the account trusts the pool's shares. Horizon lists such a
 * trustline as a balance with `asset_type: "liquidity_pool_shares"` and the
 * pool's id. An unknown balance shape does not block (same fail-open contract
 * as the claimable-balance check).
 */
function hasPoolShareTrustline(balances: unknown, poolId: string): boolean {
  if (!Array.isArray(balances)) return true
  const target = poolId.toLowerCase()
  return balances.some(
    (balance: { asset_type?: string; liquidity_pool_id?: string }) =>
      balance.asset_type === "liquidity_pool_shares" &&
      typeof balance.liquidity_pool_id === "string" &&
      balance.liquidity_pool_id.toLowerCase() === target
  )
}

/**
 * Builds, signs, and submits one liquidity pool operation through the
 * connected wallet. Shared by {@link depositLiquidity} and
 * {@link withdrawLiquidity}, which differ only by operation.
 *
 * With `requirePoolShareTrustline`, the account record loaded for the
 * sequence number is also checked for a trustline to the pool's shares, so an
 * impossible deposit is refused before the wallet opens.
 *
 * @throws {StellarError} on every non-success path: `WALLET_NOT_CONNECTED`,
 *         `VALIDATION_ERROR` (not in a browser), `NETWORK_ERROR` when offline,
 *         `NO_TRUSTLINE` for an untrusted pool deposit, a mapped submission
 *         error (marked, see {@link isLiquidityPoolSubmissionFailure}), or any
 *         mapped network error. An abort rethrows the original error.
 */
async function submitPoolOperation(
  runtime: LiquidityPoolRuntime,
  poolId: string,
  operation: xdr.Operation,
  feeOptions: FeeOptions,
  requirePoolShareTrustline = false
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

  // Fail before building or signing when the wallet is on another network:
  // a deposit signed for the wrong network can never be valid.
  assertWalletNetwork(network, wallet)

  // Fail fast offline — a signed transaction is never queued for later.
  if (!onlineManager.isOnline()) throw offlineError()

  let txHash = ""
  try {
    onPhase?.("building")
    const server = getHorizonServer(networkConfig)
    const sourceAcc = await server.loadAccount(wallet.address)

    // Refuse a deposit that cannot succeed before the wallet opens: the same
    // account record is reused, so this costs no extra request (#701).
    if (requirePoolShareTrustline && !hasPoolShareTrustline(sourceAcc.balances, poolId)) {
      throw createStellarError(
        "NO_TRUSTLINE",
        `The account has no trustline for the shares of pool ${poolId}. ` +
          "Add one with addTrustline({ pool: { assetA, assetB } }) before depositing."
      )
    }

    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), feeOptions)

    const tx = new TransactionBuilder(sourceAcc, { fee, networkPassphrase })
      .addOperation(operation)
      .setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()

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
    // Same point as sendPayment: Horizon has answered with the ledger result.
    onPhase?.("confirming")

    if (!res.successful) {
      throw Object.assign(toSubmissionError(res), { isSubmissionFailure: true, hash: res.hash })
    }

    // The deposit or withdrawal changed both the account's balances and the pool's reserves.
    invalidateAccountData(queryStore, networkConfig, network, [wallet.address])
    queryStore?.invalidate(liquidityPoolKey(networkConfig.horizonUrl, network, poolId))

    return { hash: res.hash, status: "success" }
  } catch (err) {
    const error = toStellarError(err)
    // A 504 leaves the outcome unknown: keep the hash so the caller can poll.
    if (error?.code === "TX_TIMEOUT" && txHash)
      throw createStellarError("TX_TIMEOUT", error.message, { raw: err, hash: txHash })
    throw error ?? err
  }
}

/**
 * Deposits into an AMM liquidity pool. See {@link submitPoolOperation} for the
 * error contract. An account without a trustline for the pool's shares is
 * refused with `NO_TRUSTLINE` before the wallet opens (the network's
 * `op_no_trust` still maps to `NO_TRUSTLINE` if the trustline is removed in
 * between); create one with `addTrustline({ pool: { assetA, assetB } })`.
 */
export function depositLiquidity(
  runtime: LiquidityPoolRuntime,
  { poolId, maxAmountA, maxAmountB, minPrice, maxPrice, ...feeOptions }: LiquidityPoolDepositOptions
): Promise<TransactionResult> {
  return submitPoolOperation(
    runtime,
    poolId,
    Operation.liquidityPoolDeposit({
      liquidityPoolId: poolId,
      maxAmountA,
      maxAmountB,
      minPrice,
      maxPrice,
    }),
    feeOptions,
    true
  )
}

/** Withdraws from an AMM liquidity pool. See {@link submitPoolOperation} for the error contract. */
export function withdrawLiquidity(
  runtime: LiquidityPoolRuntime,
  { poolId, amount, minAmountA, minAmountB, ...feeOptions }: LiquidityPoolWithdrawOptions
): Promise<TransactionResult> {
  return submitPoolOperation(
    runtime,
    poolId,
    Operation.liquidityPoolWithdraw({
      liquidityPoolId: poolId,
      amount,
      minAmountA,
      minAmountB,
    }),
    feeOptions
  )
}
