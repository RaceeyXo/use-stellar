import * as StellarSdk from "@stellar/stellar-sdk"
import { accountKey } from "./keys"
import type { NetworkConfig, StellarNetwork } from "../types"

/**
 * Account-scoped query families a successful write can change. Each one is a
 * cache key that starts `[kind, horizonUrl, network, address, ...]`.
 */
export type AccountDataKind =
  "account" | "payments" | "transactionHistory" | "offers" | "trades" | "claimableBalance"

/** What a plain payment, trustline, pool or contract write can change. */
export const DEFAULT_ACCOUNT_DATA_KINDS: readonly AccountDataKind[] = [
  "account",
  "payments",
  "transactionHistory",
  "claimableBalance",
]

/** What a write that touches the DEX (offers, path payments) can also change. */
export const TRADING_ACCOUNT_DATA_KINDS: readonly AccountDataKind[] = [
  ...DEFAULT_ACCOUNT_DATA_KINDS,
  "offers",
  "trades",
]

// Shape checks only: a malformed address simply matches no cached entry.
const ACCOUNT_ID = /^G[A-Z2-7]{55}$/
const MUXED_ID = /^M[A-Z2-7]{68}$/

export interface InvalidatableStore {
  invalidate: (key: readonly unknown[]) => void
  invalidatePrefix?: (prefix: readonly unknown[]) => void
}

/**
 * The `G...` account a destination refers to, or `null` when it is not an
 * account address. A muxed `M...` address is reduced to its base account,
 * whose balances are the ones that change.
 */
export function toBaseAccount(address: string | null | undefined): string | null {
  if (!address) return null
  if (ACCOUNT_ID.test(address)) return address
  if (MUXED_ID.test(address)) {
    try {
      const base = StellarSdk.MuxedAccount.fromAddress(address, "0").baseAccount().accountId()
      return ACCOUNT_ID.test(base) ? base : null
    } catch {
      return null
    }
  }
  return null
}

/**
 * Marks the named accounts' cached data stale across the given query
 * families, so every mounted hook for them refetches.
 *
 * Only the listed accounts are touched: each prefix ends with the full
 * address, and the store compares serialised keys, so `["payments", url,
 * network, "GA..."]` never matches another account whose address merely
 * starts with the same characters. Paged keys (limit, order, cursor) are all
 * covered because the prefix stops at the address.
 *
 * Non-account destinations (federation names, contract ids) are skipped.
 * Stores without `invalidatePrefix` fall back to invalidating the account
 * entry alone.
 */
export function invalidateAccountData(
  store: InvalidatableStore | undefined,
  networkConfig: Pick<NetworkConfig, "horizonUrl">,
  network: StellarNetwork,
  accounts: ReadonlyArray<string | null | undefined>,
  kinds: readonly AccountDataKind[] = DEFAULT_ACCOUNT_DATA_KINDS
): void {
  if (!store) return
  const addresses = new Set(
    accounts.map(toBaseAccount).filter((value): value is string => value !== null)
  )
  for (const address of addresses) {
    if (!store.invalidatePrefix) {
      store.invalidate(accountKey(networkConfig.horizonUrl, network, address))
      continue
    }
    for (const kind of kinds) {
      store.invalidatePrefix([kind, networkConfig.horizonUrl, network, address])
    }
  }
}

/**
 * Marks every cached order book on this network stale. Used after a write
 * that places, changes or crosses offers; order book keys are per asset pair,
 * not per account, so they cannot be narrowed further.
 */
export function invalidateOrderBooks(
  store: InvalidatableStore | undefined,
  networkConfig: Pick<NetworkConfig, "horizonUrl">,
  network: StellarNetwork
): void {
  store?.invalidatePrefix?.(["orderbook", networkConfig.horizonUrl, network])
}
