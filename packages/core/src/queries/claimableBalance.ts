import { getHorizonServer } from "../utils"
import { toStellarError } from "../errors"
import { claimableBalanceKey } from "../cache/keys"
import type { ClaimableBalance, ClaimPredicate, NetworkConfig } from "../types"

export { claimableBalanceKey }

interface HorizonClaimant {
  destination: string
  predicate: ClaimPredicate
}
interface HorizonBalanceRecord {
  id: string
  asset: string
  amount: string
  claimants: HorizonClaimant[]
  sponsor?: string
  last_modified_time?: string
}
interface HorizonPage {
  records: HorizonBalanceRecord[]
  next: () => Promise<HorizonPage>
  prev: () => Promise<HorizonPage>
}

export interface ClaimableBalancePage {
  balances: ClaimableBalance[]
  hasNext: boolean
  hasPrev: boolean
  next: (() => Promise<ClaimableBalancePage>) | null
  prev: (() => Promise<ClaimableBalancePage>) | null
}

function mapBalance(record: HorizonBalanceRecord): ClaimableBalance {
  return {
    id: record.id,
    asset: record.asset,
    amount: record.amount,
    claimants: record.claimants.map(claimant => ({
      destination: claimant.destination,
      predicate: claimant.predicate,
    })),
    sponsor: record.sponsor,
    lastModifiedTime: record.last_modified_time,
  }
}

function mapPage(page: HorizonPage, limit: number, hasPrev: boolean): ClaimableBalancePage {
  const hasNext = page.records.length > limit
  return {
    balances: page.records.slice(0, limit).map(mapBalance),
    hasNext,
    hasPrev,
    next: hasNext ? async () => mapPage(await page.next(), limit, true) : null,
    prev: hasPrev ? async () => mapPage(await page.prev(), limit, false) : null,
  }
}

export async function fetchClaimableBalancePage(
  networkConfig: NetworkConfig,
  params: { address: string; limit?: number },
  options: { signal?: AbortSignal } = {}
): Promise<ClaimableBalancePage> {
  const limit = params.limit && params.limit > 0 ? params.limit : 10
  try {
    const result = (await getHorizonServer(networkConfig)
      .claimableBalances()
      .claimant(params.address)
      .limit(limit + 1)
      .call()) as unknown as HorizonPage
    return mapPage(result, limit, false)
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err)
    if (stellarError?.code === "ACCOUNT_NOT_FOUND") {
      return { balances: [], hasNext: false, hasPrev: false, next: null, prev: null }
    }
    throw stellarError ?? err
  }
}

export async function fetchClaimableBalance(
  networkConfig: NetworkConfig,
  params: { address: string; limit?: number },
  options: { signal?: AbortSignal } = {}
): Promise<ClaimableBalance[]> {
  return (await fetchClaimableBalancePage(networkConfig, params, options)).balances
}

export const fetchClaimableBalances = fetchClaimableBalance

function evaluatePredicate(
  predicate: ClaimPredicate,
  now: Date,
  relativeOrigin?: string
): boolean {
  if ("unconditional" in predicate) return true
  if ("and" in predicate) return predicate.and.every(item => evaluatePredicate(item, now, relativeOrigin))
  if ("or" in predicate) return predicate.or.some(item => evaluatePredicate(item, now, relativeOrigin))
  if ("not" in predicate) return !evaluatePredicate(predicate.not, now, relativeOrigin)
  if ("abs_before" in predicate) return now.getTime() < new Date(predicate.abs_before).getTime()
  if ("rel_before" in predicate) {
    if (!relativeOrigin) return false
    const deadline = new Date(relativeOrigin).getTime() + Number(predicate.rel_before) * 1000
    return now.getTime() < deadline
  }
  return false
}

/** Returns whether the named claimant can claim this balance at `now`. */
export function isClaimable(balance: ClaimableBalance, address: string, now = new Date()): boolean {
  const claimant = balance.claimants.find(item => item.destination === address)
  return claimant
    ? evaluatePredicate(claimant.predicate, now, balance.lastModifiedTime)
    : false
}
