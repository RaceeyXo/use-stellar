import {
  computed,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue"
import {
  tradesKey,
  fetchTradesPage,
  assetToKey,
  normalizeTrade,
  type Asset,
  type NormalizedTrade,
  type StellarError,
  type TradesPageResult,
  restorePrevPage,
  splitPrevOverfetchedPage,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"
export type { MaybeRefOrGetter } from "vue"

export interface UseTradesOptions {
  /**
   * Stellar account address. When provided, only trades involving this
   * account are returned. Also used to derive `side` on each trade.
   * Defaults to the connected wallet address if omitted.
   */
  address?: MaybeRefOrGetter<string | null | undefined>
  /**
   * The asset you want on the base side of every returned trade.
   * Must be paired with `counterAsset`. Together they filter to a specific
   * orderbook and also define the normalized orientation rule.
   */
  baseAsset?: Asset | null
  /**
   * The asset you want on the counter side of every returned trade.
   * Must be paired with `baseAsset`.
   */
  counterAsset?: Asset | null
  /** Number of trades per page (default 10). */
  limit?: MaybeRefOrGetter<number>
  /** Sort order (default `"desc"` — most recent first). */
  order?: MaybeRefOrGetter<"asc" | "desc">
  /** Retries after a rate limit (429), honouring `Retry-After`. */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseTradesReturn {
  trades: ComputedRef<NormalizedTrade[]>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
  /** `true` when a next page is available. */
  hasNext: ComputedRef<boolean>
  /** `true` when a previous page is available. */
  hasPrev: ComputedRef<boolean>
  /** Load the next page of trades. */
  fetchNext: () => Promise<void>
  /** Load the previous page of trades. */
  fetchPrev: () => Promise<void>
}

interface PageState {
  trades: NormalizedTrade[]
  hasNext: boolean
  hasPrev: boolean
}

export function useTrades(options: UseTradesOptions = {}): UseTradesReturn {
  const runtime = useStellarRuntime()

  const address = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const limit = computed(() => toValue(options.limit) ?? 10)
  const order = computed(() => toValue(options.order) ?? "desc")

  // Memoize asset identity on primitive values, not object references.
  const baseAssetKey = computed(() => assetToKey(options.baseAsset))
  const counterAssetKey = computed(() => assetToKey(options.counterAsset))

  // At least one filter must be provided; otherwise the query is disabled.
  const enabled = computed(
    () => address.value !== null || (options.baseAsset !== null && options.baseAsset !== undefined)
  )

  type Cursor = TradesPageResult["nextCursor"]
  interface Page extends PageState {
    nextCursor: Cursor
    prevCursor: Cursor
  }

  // The first page comes from the shared query cache, so every composable on
  // the same key sees it. A page reached with fetchNext/fetchPrev overrides it
  // until the query parameters change.
  const pageOverride: Ref<Page | null> = shallowRef(null)

  const query = useQuery<Page>({
    store: runtime.queryStore,
    queryKey: () => {
      if (!enabled.value) {
        return ["trades", "disabled"] as const
      }
      return tradesKey(
        runtime.networkConfig.horizonUrl,
        runtime.networkConfig.network,
        address.value ?? "",
        baseAssetKey.value,
        counterAssetKey.value,
        limit.value,
        order.value
      )
    },
    queryFn: async () => {
      const page = await fetchTradesPage(runtime.networkConfig, {
        address: address.value,
        baseAsset: options.baseAsset,
        counterAsset: options.counterAsset,
        limit: limit.value,
        order: order.value,
      })
      return {
        trades: page.records,
        hasNext: page.hasNext,
        hasPrev: page.hasPrev,
        nextCursor: page.nextCursor,
        prevCursor: page.prevCursor,
      }
    },
    enabled: () => enabled.value,
    maxRetries: options.maxRetries,
  })

  const current = computed<Page | null>(() =>
    enabled.value ? (pageOverride.value ?? query.data.value ?? null) : null
  )

  const navigate = async (direction: "next" | "prev") => {
    const cursor = direction === "next" ? current.value?.nextCursor : current.value?.prevCursor
    if (!cursor) return
    const raw = await cursor()
    const res = direction === "prev" ? restorePrevPage(raw) : raw
    const prevSplit = direction === "prev" ? splitPrevOverfetchedPage(res.records, limit.value) : null
    const hasMore = prevSplit ? prevSplit.hasPrev : res.records.length > limit.value
    const records = prevSplit ? prevSplit.records : hasMore ? res.records.slice(0, limit.value) : res.records
    const normalized = records.map(rec =>
      normalizeTrade(rec, address.value ?? null, options.baseAsset ?? null)
    )
    pageOverride.value = {
      trades: normalized,
      hasNext: direction === "next" ? hasMore : true,
      hasPrev: direction === "prev" ? hasMore : true,
      nextCursor: res.records.length > 0 ? () => res.next() : null,
      prevCursor: res.records.length > 0 ? () => res.prev() : null,
    }
  }
  const fetchNext = () => navigate("next")
  const fetchPrev = () => navigate("prev")

  // Back to the first page whenever the query parameters change.
  const stopWatch = watch(
    () => [
      address.value,
      baseAssetKey.value,
      counterAssetKey.value,
      limit.value,
      order.value,
      enabled.value,
    ],
    () => {
      pageOverride.value = null
    }
  )

  onScopeDispose(() => {
    stopWatch()
    pageOverride.value = null
  })

  return {
    trades: computed(() => current.value?.trades ?? []),
    loading: computed(() => query.loading.value),
    error: computed(() => query.error.value as StellarError | null),
    refetch: query.refetch,
    hasNext: computed(() => current.value?.hasNext ?? false),
    hasPrev: computed(() => current.value?.hasPrev ?? false),
    fetchNext,
    fetchPrev,
  }
}
