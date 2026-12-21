import { useCallback, useEffect, useRef } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { feeStatsKey, fetchFeeStats, type ParsedFeeStats } from "../queries/feeStats"
import { createStellarError, toStellarError } from "../errors"
import { focusManager } from "../runtime/focusManager"
import type { FeeUrgency, UseFeeStatsOptions, UseFeeStatsReturn } from "../types"

const DEFAULT_WATCH_INTERVAL = 10_000
const MAX_INTERVAL_MS = 2_147_483_647
const EMPTY_PERCENTILES: UseFeeStatsReturn["percentiles"] = {
  p10: "",
  p50: "",
  p90: "",
  p95: "",
  p99: "",
}

function resolveInterval(interval: number | undefined): number {
  return typeof interval === "number" &&
    Number.isFinite(interval) &&
    interval > 0 &&
    interval <= MAX_INTERVAL_MS
    ? interval
    : DEFAULT_WATCH_INTERVAL
}

function maxStroop(left: string, right: string): string {
  return BigInt(left) >= BigInt(right) ? left : right
}

/** Loads and shares Horizon fee statistics through the provider query cache. */
export function useFeeStats({
  watch = false,
  interval = DEFAULT_WATCH_INTERVAL,
}: UseFeeStatsOptions = {}): UseFeeStatsReturn {
  const { network, networkConfig, queryStore } = useStellarContext()
  const queryKey = feeStatsKey(networkConfig.horizonUrl, network)
  const {
    data: stats,
    loading,
    error: rawError,
    updatedAt,
    refetch: queryRefetch,
  } = useQuery<ParsedFeeStats>({
    queryKey,
    queryFn: () => fetchFeeStats(networkConfig),
    store: queryStore,
  })

  const refetchRef = useRef(queryRefetch)
  refetchRef.current = queryRefetch
  useEffect(() => {
    if (!watch) return
    let timer: ReturnType<typeof setInterval> | undefined
    const start = () => {
      if (timer) clearInterval(timer)
      if (!focusManager.isFocused()) return
      timer = setInterval(() => {
        if (focusManager.isFocused()) refetchRef.current()
      }, resolveInterval(interval))
    }
    start()
    const unsubscribe = focusManager.subscribe(focused => {
      if (timer) clearInterval(timer)
      timer = undefined
      if (focused) {
        refetchRef.current()
        start()
      }
    })
    return () => {
      if (timer) clearInterval(timer)
      unsubscribe()
    }
  }, [watch, interval, networkConfig.horizonUrl])

  const suggested = useCallback(
    (urgency: FeeUrgency = "normal"): string => {
      if (!stats) {
        throw createStellarError(
          "VALIDATION_ERROR",
          "Fee stats have not loaded yet. Wait until loading is false before calling suggested()."
        )
      }
      if (urgency !== "low" && urgency !== "normal" && urgency !== "high") {
        throw createStellarError(
          "VALIDATION_ERROR",
          `Unknown fee urgency ${JSON.stringify(urgency)}. Use "low", "normal", or "high".`
        )
      }
      const percentile =
        urgency === "low"
          ? stats.percentiles.p50
          : urgency === "high"
            ? stats.percentiles.p99
            : stats.percentiles.p90
      return maxStroop(percentile, stats.baseFee)
    },
    [stats]
  )

  // Resolves once the request settles, as it did before the cache. The forced
  // fetch registers its promise in the store synchronously, so it can be
  // awaited here; its error is already reported through `error`.
  const refetch = useCallback(async () => {
    queryRefetch()
    await queryStore.getInflightPromise(queryKey)?.catch(() => undefined)
    // queryKey is rebuilt each render; its parts are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [queryRefetch, queryStore, networkConfig.horizonUrl, network])

  const error = rawError
    ? (toStellarError(rawError) ?? createStellarError("UNKNOWN", "Fee stats request failed."))
    : null
  return {
    baseFee: stats?.baseFee ?? "",
    percentiles: stats?.percentiles ?? EMPTY_PERCENTILES,
    isSurging: stats !== null && BigInt(stats.mode) > BigInt(stats.baseFee),
    suggested,
    loading,
    error,
    lastUpdated: updatedAt ? new Date(updatedAt) : null,
    isStale: Boolean(error && stats),
    refetch,
  }
}
