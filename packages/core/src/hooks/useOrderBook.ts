import { useCallback, useEffect, useRef } from "react"
import { useQuery } from "../cache"
import { useStellarContext } from "../context/StellarProvider"
import { fetchOrderBook, orderBookKey } from "../queries/orderBook"
import type { StellarError, UseOrderbookOptions, UseOrderbookReturn } from "../types"
import { DEFAULT_POLL_INTERVAL, startFocusAwarePoller } from "../runtime/poller"

export function useOrderbook({
  selling,
  buying,
  limit = 20,
  watch = false,
  interval = DEFAULT_POLL_INTERVAL,
  enabled = true,
}: UseOrderbookOptions): UseOrderbookReturn {
  const { network, networkConfig, queryStore } = useStellarContext()
  const queryKey = orderBookKey(networkConfig.horizonUrl, network, selling, buying, limit)
  const query = useQuery({
    queryKey,
    queryFn: () => fetchOrderBook(networkConfig, { selling, buying, limit }),
    store: queryStore,
    enabled,
  })
  const { refetch: runRefetch } = query
  const refetch = useCallback(async () => runRefetch(), [runRefetch])
  // Read by the poller on every tick, so it always polls the current book.
  const latest = useRef({ refetch: runRefetch, queryKey })
  useEffect(() => {
    latest.current = { refetch: runRefetch, queryKey }
  })
  const { rateLimitedUntilRef } = query
  useEffect(() => {
    if (!watch || !enabled) return
    // Paused while the app is hidden, one refresh on focus, no request while
    // a Retry-After window from a 429 is open, and no second request while
    // one (or its retry back-off) is still in flight.
    return startFocusAwarePoller({
      interval,
      poll: () => latest.current.refetch(),
      blockedUntil: () => rateLimitedUntilRef.current,
      isBusy: () => queryStore.isLoading(latest.current.queryKey),
    })
  }, [watch, enabled, interval, rateLimitedUntilRef, queryStore])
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
