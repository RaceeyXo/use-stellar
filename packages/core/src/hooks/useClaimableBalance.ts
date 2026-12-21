import { useCallback, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import { useQuery } from "../cache"
import {
  fetchClaimableBalancePage,
  claimableBalanceKey,
  DEFAULT_CLAIMABLE_BALANCE_LIMIT,
  type ClaimableBalancePage,
  type ClaimableBalancePageDirection,
} from "../queries/claimableBalance"
import type { ClaimableBalance, StellarError } from "../types"

export interface UseClaimableBalanceOptions {
  address?: string | null // defaults to connected wallet address
  /** Balances per page, 1–199. Defaults to 10. */
  limit?: number
  /** Override the provider-level staleTime for this hook instance (ms). */
  staleTime?: number
  /**
   * Maximum number of automatic retries on retriable failures (429, 5xx,
   * network errors). Default: 3. Set to 0 to disable.
   */
  maxRetries?: number
}

export interface UseClaimableBalanceReturn {
  /** The balances on the current page. */
  balances: ClaimableBalance[]
  /** `true` while the current page, or the page being moved to, loads. */
  loading: boolean
  error: StellarError | null
  /**
   * `true` when `error` is set but `balances` still holds data from a
   * previous successful fetch (stale-while-revalidate). `false` once a
   * fetch succeeds again, or when there is no data to be stale.
   */
  isStale: boolean
  /** Refetches the current page. */
  refetch: () => void
  /** Moves to the next page. Resolves once it has loaded (or failed). */
  fetchNext: () => Promise<void>
  /** Moves to the previous page. Resolves once it has loaded (or failed). */
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

interface Position {
  /** The address/network/limit the position belongs to. */
  identity: string
  cursor: string
  direction: ClaimableBalancePageDirection
}

/**
 * Fetches claimable balances for the connected wallet or any Stellar address,
 * one page at a time.
 *
 * Every page is cached in the shared QueryStore under its own key, so pages
 * are deduplicated across hook instances, and a write that invalidates the
 * account's claimable balances refreshes the page on screen. Moving pages
 * keeps the current page visible until the next one has loaded. Changing the
 * address, network or `limit` goes back to the first page.
 *
 * Follows a stale-while-revalidate contract: a failed fetch never clears
 * `balances` — it only sets `error` and flips `isStale` to `true`, so the
 * consumer can keep rendering the last known-good balances instead of
 * nothing. Horizon reporting no claimable balances (a 404) is a legitimately
 * empty result rather than a failure, and yields an empty list.
 *
 * Use `isClaimable(balance, address)` to check whether a balance can be
 * claimed now.
 *
 * @example
 * const { balances, hasNext, fetchNext } = useClaimableBalance({ limit: 20 })
 */
export function useClaimableBalance({
  address,
  limit = DEFAULT_CLAIMABLE_BALANCE_LIMIT,
  staleTime,
  maxRetries,
}: UseClaimableBalanceOptions = {}): UseClaimableBalanceReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const resolvedAddress = address ?? wallet.address
  const baseKey = resolvedAddress
    ? claimableBalanceKey(networkConfig.horizonUrl, network, resolvedAddress)
    : null
  const identity = baseKey ? JSON.stringify([...baseKey, limit]) : null

  // A position from another address, network or page size is ignored, so a
  // switch never shows a page of the previous account.
  const [position, setPosition] = useState<Position | null>(null)
  const current = position && position.identity === identity ? position : null
  const [navigation, setNavigation] = useState<{
    identity: string
    loading: boolean
    error: StellarError | null
  } | null>(null)
  const nav = navigation && navigation.identity === identity ? navigation : null

  const pageKey = useCallback(
    (cursor: string, direction: ClaimableBalancePageDirection) =>
      baseKey
        ? [...baseKey, limit, direction, cursor]
        : (["claimableBalance", "disabled"] as const),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- baseKey is derived from these
    [networkConfig.horizonUrl, network, resolvedAddress, limit]
  )
  const loadPage = useCallback(
    (cursor: string, direction: ClaimableBalancePageDirection) =>
      fetchClaimableBalancePage(networkConfig, {
        address: resolvedAddress!,
        limit,
        cursor: cursor || undefined,
        direction,
      }),
    [networkConfig, resolvedAddress, limit]
  )

  const query = useQuery<ClaimableBalancePage>({
    queryKey: pageKey(current?.cursor ?? "", current?.direction ?? "next"),
    queryFn: () => loadPage(current?.cursor ?? "", current?.direction ?? "next"),
    store: queryStore,
    staleTime,
    enabled: Boolean(resolvedAddress),
    maxRetries,
  })
  const page = query.data

  const navigate = useCallback(
    async (direction: ClaimableBalancePageDirection) => {
      const cursor = direction === "next" ? page?.nextCursor : page?.prevCursor
      if (!identity || !cursor) return
      const key = pageKey(cursor, direction)
      setNavigation({ identity, loading: true, error: null })
      let pending: Promise<ClaimableBalancePage> | null = null
      try {
        // Load the page into the cache before moving to it, so the current
        // page stays on screen until the new one is ready.
        if (!queryStore.isFresh(key, staleTime)) {
          pending =
            queryStore.getInflightPromise<ClaimableBalancePage>(key) ?? loadPage(cursor, direction)
          queryStore.setLoading(key, pending)
          const data = await pending
          if (queryStore.isLatestFetch(key, pending)) queryStore.setData(key, data)
        }
        setPosition({ identity, cursor, direction })
        setNavigation(null)
      } catch (cause) {
        if (pending && queryStore.isLatestFetch(key, pending)) queryStore.setError(key, cause)
        setNavigation({ identity, loading: false, error: toStellarError(cause) })
      }
    },
    [identity, page, pageKey, loadPage, queryStore, staleTime]
  )

  const { refetch: runRefetch } = query
  const refetch = useCallback(() => {
    setNavigation(null)
    runRefetch()
  }, [runRefetch])
  const fetchNext = useCallback(() => navigate("next"), [navigate])
  const fetchPrev = useCallback(() => navigate("prev"), [navigate])

  const error = nav?.error ?? (query.error ? toStellarError(query.error) : null)
  const balances = page?.balances ?? []

  return {
    balances,
    loading: query.loading || Boolean(nav?.loading),
    error,
    // Stale-while-revalidate: `balances` still holds the previous good result
    // while `error` is set, so a consumer can tell "old data" from "no data".
    isStale: error !== null && balances.length > 0,
    refetch,
    fetchNext,
    fetchPrev,
    hasNext: page?.hasNext ?? false,
    hasPrev: page?.hasPrev ?? false,
  }
}
