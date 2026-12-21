import { computed, shallowRef, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  claimableBalanceKey,
  fetchClaimableBalancePage,
  toStellarError,
  DEFAULT_CLAIMABLE_BALANCE_LIMIT,
  type ClaimableBalance,
  type ClaimableBalancePage,
  type ClaimableBalancePageDirection,
  type StellarError,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseClaimableBalanceOptions {
  address?: MaybeRefOrGetter<string | null | undefined>
  /** Balances per page, 1–199. Defaults to 10, as in the React hook. */
  limit?: MaybeRefOrGetter<number | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  /**
   * Retries after a rate limit (429) or a server error, honouring `Retry-After`.
   * Defaults to 3, as in the React hook; 0 disables retrying.
   */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseClaimableBalanceReturn {
  /** The balances on the current page. */
  balances: ComputedRef<ClaimableBalance[]>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  /** `true` when `error` is set while `balances` still holds the last good page. */
  isStale: ComputedRef<boolean>
  /** Refetches the current page. */
  refetch: () => Promise<void>
  /** Moves to the next page. Resolves once it has loaded (or failed). */
  fetchNext: () => Promise<void>
  /** Moves to the previous page. Resolves once it has loaded (or failed). */
  fetchPrev: () => Promise<void>
  hasNext: ComputedRef<boolean>
  hasPrev: ComputedRef<boolean>
}

interface Position {
  identity: string
  cursor: string
  direction: ClaimableBalancePageDirection
}

/**
 * Claimable balances for the connected wallet or any address, one page at a
 * time. Matches the React `useClaimableBalance`: each page is cached under its
 * own key, the current page stays visible while the next one loads, and a
 * change of address, network or `limit` goes back to the first page.
 */
export function useClaimableBalance(
  options: UseClaimableBalanceOptions = {}
): UseClaimableBalanceReturn {
  const runtime = useStellarRuntime()
  const address = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const limit = computed(() => toValue(options.limit) ?? DEFAULT_CLAIMABLE_BALANCE_LIMIT)
  const baseKey = () =>
    claimableBalanceKey(runtime.networkConfig.horizonUrl, runtime.network, address.value ?? "")
  const identity = computed(() =>
    address.value === null ? null : JSON.stringify([...baseKey(), limit.value])
  )

  // A position from another address, network or page size is ignored, so a
  // switch never shows a page of the previous account.
  const position = shallowRef<Position | null>(null)
  const current = computed(() =>
    position.value && position.value.identity === identity.value ? position.value : null
  )
  const navigation = shallowRef<{
    identity: string
    loading: boolean
    error: StellarError | null
  } | null>(null)
  const nav = computed(() =>
    navigation.value && navigation.value.identity === identity.value ? navigation.value : null
  )

  const pageKey = (cursor: string, direction: ClaimableBalancePageDirection) => [
    ...baseKey(),
    limit.value,
    direction,
    cursor,
  ]
  const loadPage = (cursor: string, direction: ClaimableBalancePageDirection) =>
    fetchClaimableBalancePage(runtime.networkConfig, {
      address: address.value!,
      limit: limit.value,
      cursor: cursor || undefined,
      direction,
    })

  const query = useQuery<ClaimableBalancePage>({
    store: runtime.queryStore,
    queryKey: () => pageKey(current.value?.cursor ?? "", current.value?.direction ?? "next"),
    queryFn: () => loadPage(current.value?.cursor ?? "", current.value?.direction ?? "next"),
    enabled: () => address.value !== null,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })

  async function navigate(direction: ClaimableBalancePageDirection): Promise<void> {
    const page = query.data.value
    const cursor = direction === "next" ? page?.nextCursor : page?.prevCursor
    const id = identity.value
    if (!id || !cursor) return
    const key = pageKey(cursor, direction)
    const store = runtime.queryStore
    navigation.value = { identity: id, loading: true, error: null }
    let pending: Promise<ClaimableBalancePage> | null = null
    try {
      // Load the page into the cache before moving to it, so the current page
      // stays on screen until the new one is ready.
      if (!store.isFresh(key, toValue(options.staleTime))) {
        pending = store.getInflightPromise<ClaimableBalancePage>(key) ?? loadPage(cursor, direction)
        store.setLoading(key, pending)
        const data = await pending
        if (store.isLatestFetch(key, pending)) store.setData(key, data)
      }
      if (identity.value !== id) return
      position.value = { identity: id, cursor, direction }
      navigation.value = null
    } catch (cause) {
      if (pending && store.isLatestFetch(key, pending)) store.setError(key, cause)
      if (identity.value === id)
        navigation.value = { identity: id, loading: false, error: toStellarError(cause) }
    }
  }

  const error = computed<StellarError | null>(
    () => nav.value?.error ?? (query.error.value ? toStellarError(query.error.value) : null)
  )
  const balances = computed(() => query.data.value?.balances ?? [])

  return {
    balances,
    loading: computed(() => query.loading.value || Boolean(nav.value?.loading)),
    error,
    isStale: computed(() => error.value !== null && balances.value.length > 0),
    refetch: async () => {
      navigation.value = null
      await query.refetch()
    },
    fetchNext: () => navigate("next"),
    fetchPrev: () => navigate("prev"),
    hasNext: computed(() => query.data.value?.hasNext ?? false),
    hasPrev: computed(() => query.data.value?.hasPrev ?? false),
  }
}
