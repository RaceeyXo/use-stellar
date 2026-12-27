import { Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk"
import { assertWalletNetwork } from "../runtime/network"
import { getHorizonServer, DEFAULT_TRANSACTION_TIMEOUT, canSignTransactions } from "../utils"
import { asFeeSource, resolveFee } from "../utils/fees"
import { getWalletAdapter } from "../wallets"
import { createStellarError, toStellarError } from "../errors"
import { offlineError, onlineManager } from "../runtime/onlineManager"
import {
  invalidateAccountData,
  toBaseAccount,
  TRADING_ACCOUNT_DATA_KINDS,
  type InvalidatableStore,
} from "../cache/invalidation"
import type {
  AccountMergeBlocker,
  AccountMergeOptions,
  AccountMergeResult,
  NetworkConfig,
  StellarNetwork,
  SubmissionPhase,
  WalletState,
} from "../types"
import { bytesToHex } from "../utils/bytes"

export interface AccountMergeRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore?: InvalidatableStore
  transactionTimeout?: number
  onPhase?: (phase: SubmissionPhase) => void
}

/** The parts of a Horizon account record the merge checks read. */
export interface MergeableAccount {
  account_id: string
  balances: ReadonlyArray<{
    asset_type: string
    asset_code?: string
    asset_issuer?: string
    liquidity_pool_id?: string
    balance: string
  }>
  signers: ReadonlyArray<{ key: string; weight: number }>
  data_attr?: Record<string, string>
  num_sponsoring?: number
}

/** Enough to count open offers; Horizon pages them at most 200 at a time. */
const OFFER_PAGE = 200

/**
 * Lists what stops an account from being merged: trustlines, open offers,
 * data entries, signers other than the master key, and entries it sponsors
 * for other accounts. An empty list means the account can be merged.
 */
export function getAccountMergeBlockers(
  account: MergeableAccount,
  openOffers: number
): AccountMergeBlocker[] {
  const blockers: AccountMergeBlocker[] = []
  for (const line of account.balances) {
    if (line.asset_type === "native") continue
    if (line.asset_type === "liquidity_pool_shares") {
      blockers.push({
        kind: "trustline",
        asset: "liquidity_pool_shares",
        liquidityPoolId: line.liquidity_pool_id,
        balance: line.balance,
      })
    } else {
      blockers.push({
        kind: "trustline",
        asset: { code: line.asset_code ?? "", issuer: line.asset_issuer ?? "" },
        balance: line.balance,
      })
    }
  }
  if (openOffers > 0) blockers.push({ kind: "offers", count: openOffers })
  for (const name of Object.keys(account.data_attr ?? {})) {
    blockers.push({ kind: "data_entry", name })
  }
  for (const signer of account.signers) {
    // The master key is listed as a signer with the account's own ID.
    if (signer.key !== account.account_id && signer.weight > 0) {
      blockers.push({ kind: "signer", key: signer.key })
    }
  }
  if ((account.num_sponsoring ?? 0) > 0) {
    blockers.push({ kind: "sponsoring", count: account.num_sponsoring! })
  }
  return blockers
}

function describeBlocker(blocker: AccountMergeBlocker): string {
  switch (blocker.kind) {
    case "trustline":
      return blocker.asset === "liquidity_pool_shares"
        ? `a trustline for liquidity pool ${blocker.liquidityPoolId ?? ""} (withdraw and remove it)`
        : `a trustline for ${typeof blocker.asset === "object" ? blocker.asset.code : blocker.asset}` +
            ` (send its balance of ${blocker.balance} away, then remove it)`
    case "offers":
      return `${blocker.count >= OFFER_PAGE ? `${OFFER_PAGE} or more` : blocker.count} open offer${
        blocker.count === 1 ? "" : "s"
      } (cancel them)`
    case "data_entry":
      return `data entry "${blocker.name}" (delete it)`
    case "signer":
      return `signer ${blocker.key} (remove it)`
    case "sponsoring":
      return `it sponsors ${blocker.count} entr${blocker.count === 1 ? "y" : "ies"} for other accounts (revoke the sponsorships)`
  }
}

/**
 * Closes the connected account and sends all of its XLM to `destination`.
 * This cannot be undone.
 *
 * Before signing it checks that the account has no trustlines, offers, data
 * entries, extra signers or sponsorships (every blocker is listed in one
 * `VALIDATION_ERROR`, and in `error.raw.blockers`), and that the destination
 * is a different account that exists.
 *
 * Applies the same checks as `sendPayment`: wallet connected, network match,
 * online, the shared fee resolver and `transactionTimeout`. A 504 throws
 * `TX_TIMEOUT` carrying the transaction hash.
 *
 * On success `closedAccount` is the merged address. The wallet is not
 * disconnected: the app decides what to tell the user.
 */
export async function accountMerge(
  runtime: AccountMergeRuntime,
  options: AccountMergeOptions
): Promise<AccountMergeResult> {
  const { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase } = runtime
  let txHash = ""
  try {
    if (!wallet.connected || !wallet.address || !wallet.wallet) {
      throw createStellarError(
        "WALLET_NOT_CONNECTED",
        "Wallet not connected. Call connect() first."
      )
    }
    if (!canSignTransactions()) {
      // Server rendering: browsers and React Native can sign, a server cannot.
      throw createStellarError(
        "VALIDATION_ERROR",
        "Transaction signing is only available in the browser or React Native. " +
          'Move your component to a "use client" boundary in Next.js / Remix.'
      )
    }
    assertWalletNetwork(network, wallet)
    if (!onlineManager.isOnline()) throw offlineError()

    onPhase?.("building")
    const { destination } = options
    const isAddress =
      typeof destination === "string" &&
      (StrKey.isValidEd25519PublicKey(destination) || StrKey.isValidMed25519PublicKey(destination))
    if (!isAddress) {
      throw createStellarError(
        "VALIDATION_ERROR",
        "Invalid destination address. Pass the G... account that receives the XLM."
      )
    }
    const source = wallet.address
    if (toBaseAccount(destination) === toBaseAccount(source)) {
      throw createStellarError(
        "VALIDATION_ERROR",
        "An account cannot be merged into itself. Choose a different destination."
      )
    }

    const server = getHorizonServer(networkConfig)
    const account = await server.loadAccount(source)

    try {
      await server.loadAccount(toBaseAccount(destination)!)
    } catch (lookup) {
      const status = (lookup as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        throw createStellarError(
          "DESTINATION_NOT_FOUND",
          "The destination account does not exist. Merge into an account that is already funded."
        )
      }
      throw lookup
    }

    const offers = await server.offers().forAccount(source).limit(OFFER_PAGE).call()
    const blockers = getAccountMergeBlockers(
      account as unknown as MergeableAccount,
      offers.records.length
    )
    if (blockers.length > 0) {
      throw createStellarError(
        "VALIDATION_ERROR",
        `This account cannot be merged yet. Remove: ${blockers.map(describeBlocker).join("; ")}.`,
        { raw: { blockers } }
      )
    }

    const { networkPassphrase } = networkConfig
    const fee = await resolveFee(asFeeSource(server), options)
    const tx = new TransactionBuilder(account, { fee, networkPassphrase })
      .addOperation(Operation.accountMerge({ destination }))
      .setTimeout(transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
      .build()
    txHash = bytesToHex(tx.hash())

    onPhase?.("signing")
    const adapter = getWalletAdapter(wallet.wallet)
    const signedXdr = await adapter.signTransaction(tx.toXdr(), {
      address: source,
      network,
      networkPassphrase,
    })
    const signed = TransactionBuilder.fromXdr(signedXdr, networkPassphrase)

    onPhase?.("submitting")
    const res = await server.submitTransaction(signed)
    onPhase?.("confirming")

    if (res.successful) {
      invalidateAccountData(
        queryStore,
        networkConfig,
        network,
        [source, destination],
        TRADING_ACCOUNT_DATA_KINDS
      )
    }
    return {
      hash: res.hash,
      status: res.successful ? "success" : "failed",
      ledger: res.ledger,
      closedAccount: res.successful ? source : null,
    }
  } catch (caught) {
    const error = toStellarError(caught)
    if (error?.code === "TX_TIMEOUT" && txHash) {
      throw createStellarError("TX_TIMEOUT", error.message, { raw: caught, hash: txHash })
    }
    throw error ?? caught
  }
}
