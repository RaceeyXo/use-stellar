import { getHorizonServer } from "../utils"
import { toStellarError } from "../errors"
import { claimableBalanceKey } from "../cache/keys"
import { splitOverfetchedPage } from "./pagination"
import type { ClaimableBalance, ClaimPredicate, NetworkConfig } from "../types"

export { claimableBalanceKey }

/** Page size used when none, or an invalid one, is given. */
export const DEFAULT_CLAIMABLE_BALANCE_LIMIT = 10
/** Horizon's largest page size. */
const MAX_LIMIT = 200

/** Which way a page is read from its cursor. */
export type ClaimableBalancePageDirection = "next" | "prev"

export interface ClaimableBalancePageParams {
  address: string
  /** Balances per page, 1–200. Defaults to 10. */
  limit?: number
  /** Paging token to read from. Omit for the first page. */
  cursor?: string
  /** `"next"` reads the balances after `cursor`, `"prev"` the ones before it. */
  direction?: ClaimableBalancePageDirection
}

export interface ClaimableBalancePage {
  balances: ClaimableBalance[]
  hasNext: boolean
  hasPrev: boolean
  /** Cursor for the page after this one, or `null` on the last page. */
  nextCursor: string | null
  /** Cursor for the page before this one, or `null` on the first page. */
  prevCursor: string | null
}

/** The fields this module reads from a Horizon claimable balance record. */
interface BalanceRecord {
  id: string
  paging_token: string
  asset: string
  amount: string
  sponsor?: string
  last_modified_time?: string | null
  claimants: Array<{ destination: string; predicate: unknown }>
}

const EMPTY_PAGE: ClaimableBalancePage = {
  balances: [],
  hasNext: false,
  hasPrev: false,
  nextCursor: null,
  prevCursor: null,
}

function normalizeLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1)
    return DEFAULT_CLAIMABLE_BALANCE_LIMIT
  return Math.min(Math.floor(limit), MAX_LIMIT - 1)
}

/**
 * Narrows Horizon's loosely typed predicate to {@link ClaimPredicate}. A shape
 * this library does not know is kept as-is; {@link isClaimable} treats it as
 * not claimable rather than guessing.
 */
function toPredicate(raw: unknown): ClaimPredicate {
  if (!raw || typeof raw !== "object") return raw as ClaimPredicate
  const value = raw as Record<string, unknown>
  if (value.unconditional === true) return { unconditional: true }
  if (Array.isArray(value.and)) return { and: value.and.map(toPredicate) }
  if (Array.isArray(value.or)) return { or: value.or.map(toPredicate) }
  if (value.not !== undefined) return { not: toPredicate(value.not) }
  if (typeof value.abs_before === "string") {
    return typeof value.abs_before_epoch === "string"
      ? { abs_before: value.abs_before, abs_before_epoch: value.abs_before_epoch }
      : { abs_before: value.abs_before }
  }
  if (value.rel_before !== undefined) return { rel_before: String(value.rel_before) }
  return raw as ClaimPredicate
}

function toBalance(record: BalanceRecord): ClaimableBalance {
  return {
    id: record.id,
    asset: record.asset,
    amount: record.amount,
    claimants: record.claimants.map(claimant => ({
      destination: claimant.destination,
      predicate: toPredicate(claimant.predicate),
    })),
    sponsor: record.sponsor,
    lastModifiedTime: record.last_modified_time ?? undefined,
  }
}

/**
 * Fetches one page of the claimable balances an address can claim.
 *
 * Pages are addressed by cursor, so each one can be cached on its own key.
 * One extra record is requested to tell whether another page exists, and the
 * next cursor is the last balance shown, so no balance is skipped between
 * pages. A `"prev"` page is read backwards from the cursor and returned in
 * the same order as forward pages.
 *
 * Horizon answering 404 means the account has no claimable balances, which
 * is an empty page, not an error.
 */
export async function fetchClaimableBalancePage(
  networkConfig: NetworkConfig,
  params: ClaimableBalancePageParams,
  options: { signal?: AbortSignal } = {}
): Promise<ClaimableBalancePage> {
  const limit = normalizeLimit(params.limit)
  const backwards = params.direction === "prev" && Boolean(params.cursor)
  try {
    let request = getHorizonServer(networkConfig)
      .claimableBalances()
      .claimant(params.address)
      .limit(limit + 1)
      .order(backwards ? "desc" : "asc")
    if (params.cursor) request = request.cursor(params.cursor)
    const response = await request.call()
    const records = response.records as unknown as BalanceRecord[]

    if (backwards) {
      // Everything before the cursor is gone (claimed since): show page one.
      if (records.length === 0) {
        return fetchClaimableBalancePage(networkConfig, { ...params, cursor: undefined }, options)
      }
      const { records: shown, hasNext: morePrevious } = splitOverfetchedPage(records, limit, true)
      shown.reverse()
      return {
        balances: shown.map(toBalance),
        hasNext: true,
        hasPrev: morePrevious,
        nextCursor: shown[shown.length - 1].paging_token,
        prevCursor: morePrevious ? shown[0].paging_token : null,
      }
    }

    // Everything after the cursor has been claimed: show the first page
    // rather than an empty one with no way back.
    if (records.length === 0 && params.cursor) {
      return fetchClaimableBalancePage(networkConfig, { ...params, cursor: undefined }, options)
    }
    const {
      records: shown,
      hasNext,
      hasPrev,
    } = splitOverfetchedPage(records, limit, Boolean(params.cursor))
    return {
      balances: shown.map(toBalance),
      hasNext,
      hasPrev,
      nextCursor: hasNext ? shown[shown.length - 1].paging_token : null,
      prevCursor: hasPrev ? shown[0].paging_token : null,
    }
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err, { notFoundCode: "ACCOUNT_NOT_FOUND" })
    if (stellarError?.code === "ACCOUNT_NOT_FOUND") return EMPTY_PAGE
    throw stellarError ?? err
  }
}

/**
 * Fetches the first page of claimable balances for an address.
 * Use {@link fetchClaimableBalancePage} to read further pages.
 */
export async function fetchClaimableBalance(
  networkConfig: NetworkConfig,
  params: { address: string; limit?: number },
  options: { signal?: AbortSignal } = {}
): Promise<ClaimableBalance[]> {
  return (await fetchClaimableBalancePage(networkConfig, params, options)).balances
}

/** Plural alias matching the resource returned by this query. */
export const fetchClaimableBalances = fetchClaimableBalance

function toMillis(value: Date | number): number {
  return value instanceof Date ? value.getTime() : value
}

function deadline(predicate: { abs_before: string; abs_before_epoch?: string }): number {
  const epoch = Number(predicate.abs_before_epoch)
  if (predicate.abs_before_epoch !== undefined && Number.isFinite(epoch)) return epoch * 1000
  return Date.parse(predicate.abs_before)
}

function evaluate(predicate: ClaimPredicate, now: number, createdAt: number): boolean {
  if (!predicate || typeof predicate !== "object") return false
  if ("unconditional" in predicate) return predicate.unconditional === true
  if ("and" in predicate) return predicate.and.every(item => evaluate(item, now, createdAt))
  if ("or" in predicate) return predicate.or.some(item => evaluate(item, now, createdAt))
  if ("not" in predicate) return !evaluate(predicate.not, now, createdAt)
  if ("abs_before" in predicate) {
    const limit = deadline(predicate)
    // An unreadable time cannot prove the balance is still claimable.
    return Number.isFinite(limit) && now < limit
  }
  if ("rel_before" in predicate) {
    const seconds = Number(predicate.rel_before)
    return (
      Number.isFinite(createdAt) && Number.isFinite(seconds) && now < createdAt + seconds * 1000
    )
  }
  return false
}

/**
 * Whether `address` can claim `balance` at `now` (a `Date` or epoch
 * milliseconds; defaults to the current time).
 *
 * Evaluates the claimant's predicate locally, including nested `and`, `or`
 * and `not`. A `rel_before` is measured from the balance's
 * `lastModifiedTime`; without it, or with a predicate shape it does not
 * know, the answer is `false`. The network has the final say: a claim
 * submitted right at a time limit can still fail.
 */
export function isClaimable(
  balance: ClaimableBalance,
  address: string,
  now: Date | number = Date.now()
): boolean {
  const claimant = balance.claimants.find(item => item.destination === address)
  if (!claimant) return false
  const createdAt = balance.lastModifiedTime ? Date.parse(balance.lastModifiedTime) : NaN
  return evaluate(claimant.predicate, toMillis(now), createdAt)
}
