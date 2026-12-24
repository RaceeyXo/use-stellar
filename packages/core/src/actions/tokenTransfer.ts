import { nativeToScVal } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import { tokenBalanceKey } from "../cache/keys"
import { createSorobanServer } from "../queries/soroban"
import { tokenAddressScVal, tokenAmountScVal } from "../queries/token"
import { invokeContract, type SorobanWriteRuntime } from "./sorobanWrite"
import { baseContractAddress } from "../utils/muxedContract"
import { estimateLedgers } from "../utils/ledgerTime"

/**
 * How long an approval lasts by default: about one day, estimated at
 * `ESTIMATED_LEDGER_CLOSE_MS` (five seconds) per ledger: 17,280 ledgers. If ledgers
 * close faster (CAP-88), it is shorter in wall-clock time; pass
 * `expirationLedger` for an exact ledger.
 */
export const DEFAULT_APPROVAL_LEDGERS = estimateLedgers(24 * 60 * 60 * 1000)

const U32_MAX = 2 ** 32 - 1

export interface TokenTransferOptions {
  /** The SEP-41 token contract (a `C...` address). */
  contractId: string
  /**
   * The recipient: a `G...` account, a `C...` contract, or a `W...` muxed
   * contract address (CAP-84). A `W...` recipient is only valid for a
   * Stellar Asset Contract; other tokens reject it on-chain.
   */
  to: string
  /** Amount in the token's smallest unit. Must be greater than zero. */
  amount: bigint
}

export interface TokenApproveOptions {
  /** The SEP-41 token contract (a `C...` address). */
  contractId: string
  /** Who may spend from the connected account. */
  spender: string
  /** Allowance in the token's smallest unit. `0n` removes an approval. */
  amount: bigint
  /**
   * The ledger after which the approval lapses. Defaults to the latest ledger
   * plus {@link DEFAULT_APPROVAL_LEDGERS}.
   */
  expirationLedger?: number
}

function signerAddress(runtime: SorobanWriteRuntime): string {
  if (!runtime.wallet.connected || !runtime.wallet.address) {
    throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
  }
  return runtime.wallet.address
}

/**
 * Sends a SEP-41 `transfer` from the connected account, through
 * {@link invokeContract}, then marks the cached token balances of the sender
 * and the recipient stale so they refresh.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a non-positive amount or a bad
 *   address, and whatever {@link invokeContract} throws.
 */
export async function transferToken(
  runtime: SorobanWriteRuntime,
  { contractId, to, amount }: TokenTransferOptions
): Promise<{ hash: string }> {
  if (amount <= 0n) {
    throw createStellarError("VALIDATION_ERROR", "A transfer amount must be greater than zero.")
  }
  const from = signerAddress(runtime)
  const { hash } = await invokeContract(runtime, {
    contractId,
    method: "transfer",
    args: [
      tokenAddressScVal(from),
      tokenAddressScVal(to, { allowMuxedContract: true }),
      tokenAmountScVal(amount),
    ],
  })
  // A W... recipient's balance is held by its C... contract.
  for (const address of new Set([from, baseContractAddress(to)])) {
    runtime.queryStore?.invalidate(
      tokenBalanceKey(runtime.networkConfig.sorobanUrl, runtime.network, contractId, address)
    )
  }
  return { hash }
}

/**
 * Sends a SEP-41 `approve` from the connected account, through
 * {@link invokeContract}, letting `spender` transfer up to `amount` until
 * `expirationLedger`.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a negative amount, a bad
 *   address or ledger, and whatever {@link invokeContract} throws.
 */
export async function approveToken(
  runtime: SorobanWriteRuntime,
  { contractId, spender, amount, expirationLedger }: TokenApproveOptions
): Promise<{ hash: string }> {
  if (amount < 0n) {
    throw createStellarError("VALIDATION_ERROR", "An approval amount cannot be negative.")
  }
  const from = signerAddress(runtime)
  const spenderArg = tokenAddressScVal(spender)
  const amountArg = tokenAmountScVal(amount)

  let ledger = expirationLedger
  if (ledger === undefined) {
    const latest = await createSorobanServer(runtime.networkConfig).getLatestLedger()
    ledger = latest.sequence + DEFAULT_APPROVAL_LEDGERS
  }
  if (!Number.isInteger(ledger) || ledger < 0 || ledger > U32_MAX) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `expirationLedger must be a ledger number from 0 to ${U32_MAX}, got ${ledger}.`
    )
  }

  const { hash } = await invokeContract(runtime, {
    contractId,
    method: "approve",
    args: [tokenAddressScVal(from), spenderArg, amountArg, nativeToScVal(ledger, { type: "u32" })],
  })
  return { hash }
}
