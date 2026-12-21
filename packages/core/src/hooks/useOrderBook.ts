import { useCallback, useEffect, useRef } from "react"
import { useQuery } from "../cache"
import { useStellarContext } from "../context/StellarProvider"
import { fetchOrderBook, orderBookKey } from "../queries/orderBook"
import type { StellarError, UseOrderbookOptions, UseOrderbookReturn } from "../types"
import { focusManager } from "../runtime/focusManager"

const DEFAULT_POLL_INTERVAL = 5000

export function useOrderbook({
  selling,
  buying,
  limit = 20,
  watch = false,
  interval = 5000,
  enabled = true,
}: UseOrderbookOptions): UseOrderbookReturn {
  const { network, networkConfig, queryStore } = useStellarContext()
  const query = useQuery({
    queryKey: orderBookKey(networkConfig.horizonUrl, network, selling, buying, limit),
    queryFn: () => fetchOrderBook(networkConfig, { selling, buying, limit }),
    store: queryStore,
    enabled,
  })
  const { refetch: runRefetch } = query
  const refetch = useCallback(async () => runRefetch(), [runRefetch])
  const refetchRef = useRef(runRefetch)
  refetchRef.current = runRefetch
  useEffect(() => {
    if (!watch || !enabled) return
    const delay = Number.isFinite(interval) && interval > 0 ? interval : DEFAULT_POLL_INTERVAL
    let timer: ReturnType<typeof setInterval> | undefined
    const start = () => {
      if (timer) clearInterval(timer)
      if (!focusManager.isFocused()) return
      timer = setInterval(() => {
        const blockedUntil = query.rateLimitedUntilRef.current
        if (focusManager.isFocused() && (!blockedUntil || Date.now() >= blockedUntil)) {
          refetchRef.current()
        }
      }, delay)
    }
    start()
    const unsubscribe = focusManager.subscribe(focused => {
      if (timer) clearInterval(timer)
      timer = undefined
      if (focused) {
        const blockedUntil = query.rateLimitedUntilRef.current
        if (!blockedUntil || Date.now() >= blockedUntil) refetchRef.current()
        start()
      }
    })
    return () => {
      if (timer) clearInterval(timer)
      unsubscribe()
    }
  }, [watch, enabled, interval, query.rateLimitedUntilRef])
  return {
    bids: query.data?.bids ?? [],
    asks: query.data?.asks ?? [],
    spread: query.data?.spread ?? null,
    midPrice: query.data?.midPrice ?? null,
    loading: query.loading,
    error: query.error as StellarError | null,
    lastUpdated: query.data?.lastUpdated ?? null,
    refetch,
  }
}
