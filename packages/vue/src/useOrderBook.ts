import { computed, onScopeDispose, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  fetchOrderBook,
  orderBookKey,
  type Asset,
  type OrderBookResult,
  type StellarError,
  focusManager,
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
  const query = useQuery<OrderBookResult>({
    store: runtime.queryStore,
    queryKey: () =>
      orderBookKey(
        runtime.networkConfig.horizonUrl,
        runtime.network,
        selling.value,
        buying.value,
        limit.value
      ),
    queryFn: () =>
      fetchOrderBook(runtime.networkConfig, {
        selling: selling.value,
        buying: buying.value,
        limit: limit.value,
      }),
    enabled: () => toValue(options.enabled) ?? true,
  })
  let timer: ReturnType<typeof setInterval> | null = null
  const start = () => {
    if (timer) clearInterval(timer)
    timer = null
    if (!(toValue(options.watch) ?? false) || !(toValue(options.enabled) ?? true)) return
    if (!focusManager.isFocused()) return
    const requested = toValue(options.interval)
    const delay = typeof requested === "number" && Number.isFinite(requested) && requested > 0 ? requested : 5000
    timer = setInterval(() => {
      const blockedUntil = query.rateLimitedUntil.value
      if (focusManager.isFocused() && (!blockedUntil || Date.now() >= blockedUntil)) void query.refetch()
    }, delay)
  }
  const stopWatch = watch(
    () => [toValue(options.watch), toValue(options.enabled), toValue(options.interval)],
    start,
    { immediate: true }
  )
  const stopFocus = focusManager.subscribe(focused => {
    if (focused && (toValue(options.watch) ?? false)) {
      const blockedUntil = query.rateLimitedUntil.value
      if (!blockedUntil || Date.now() >= blockedUntil) void query.refetch()
    }
    start()
  })
  onScopeDispose(() => {
    if (timer) clearInterval(timer)
    stopWatch()
    stopFocus()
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
