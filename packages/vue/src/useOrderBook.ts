import {
  computed,
  onScopeDispose,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from "vue"
import {
  fetchOrderBook,
  orderBookKey,
  type Asset,
  type OrderBookResult,
  type StellarError,
  startFocusAwarePoller,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseOrderBookOptions {
  selling: MaybeRefOrGetter<Asset>
  buying: MaybeRefOrGetter<Asset>
  limit?: MaybeRefOrGetter<number | undefined>
  watch?: MaybeRefOrGetter<boolean | undefined>
  interval?: MaybeRefOrGetter<number | undefined>
  enabled?: MaybeRefOrGetter<boolean | undefined>
}
export interface UseOrderBookReturn {
  data: ComputedRef<OrderBookResult | null>
  bids: ComputedRef<OrderBookResult["bids"]>
  asks: ComputedRef<OrderBookResult["asks"]>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
}

export function useOrderBook(options: UseOrderBookOptions): UseOrderBookReturn {
  const runtime = useStellarRuntime()
  const selling = computed(() => toValue(options.selling))
  const buying = computed(() => toValue(options.buying))
  const limit = computed(() => toValue(options.limit) ?? 20)
  const queryKey = () =>
    orderBookKey(
      runtime.networkConfig.horizonUrl,
      runtime.network,
      selling.value,
      buying.value,
      limit.value
    )
  const query = useQuery<OrderBookResult>({
    store: runtime.queryStore,
    queryKey,
    queryFn: () =>
      fetchOrderBook(runtime.networkConfig, {
        selling: selling.value,
        buying: buying.value,
        limit: limit.value,
      }),
    enabled: () => toValue(options.enabled) ?? true,
  })
  // Paused while the app is hidden, one refresh on focus, and no request while
  // a Retry-After window from a 429 is open. Restarted when an option changes.
  let stopPoller: (() => void) | null = null
  const stopWatch = watch(
    () =>
      [
        toValue(options.watch) ?? false,
        toValue(options.enabled) ?? true,
        toValue(options.interval),
      ] as const,
    ([watching, enabled, interval]) => {
      stopPoller?.()
      stopPoller = null
      if (typeof window === "undefined" || !watching || !enabled) return
      stopPoller = startFocusAwarePoller({
        interval,
        poll: () => void query.refetch(),
        blockedUntil: () => query.rateLimitedUntil.value,
        // No second request while one (or its retry back-off) is in flight.
        isBusy: () => runtime.queryStore.isLoading(queryKey()),
      })
    },
    { immediate: true }
  )
  onScopeDispose(() => {
    stopWatch()
    stopPoller?.()
  })
  return {
    data: computed(() => query.data.value),
    bids: computed(() => query.data.value?.bids ?? []),
    asks: computed(() => query.data.value?.asks ?? []),
    loading: computed(() => query.loading.value),
    error: computed(() => query.error.value as StellarError | null),
    refetch: query.refetch,
  }
}
