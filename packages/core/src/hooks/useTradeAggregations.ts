import { useCallback, useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { tradeAggregationsKey } from "../cache/keys"
import { assetToKey } from "../queries/trades"
import {
  fetchTradeAggregations,
  isSupportedResolution,
  roundToResolution,
  SUPPORTED_RESOLUTIONS,
} from "../queries/tradeAggregations"
import { createStellarError, toStellarError } from "../errors"
import type {
  StellarError,
  TradeAggregation,
  UseTradeAggregationsOptions,
  UseTradeAggregationsReturn,
} from "../types"

/**
 * Fetches trade-aggregation (OHLCV) buckets for a market from Horizon's
 * `/trade_aggregations` endpoint, with a shared cache key so components trading
 * the same pair at the same resolution share one request.
 *
 * The time range is rounded to the resolution before it enters the cache key,
 * so passing a fresh `Date` on every render does not trigger a new request.
 * Prices are kept as strings — no floating point.
 *
 * Supported resolutions are 60, 300, 900, 3600, 86400 and 604800 seconds; any
 * other value is a type error and surfaces as a `VALIDATION_ERROR`.
 *
 * @example
 * const { data, loading } = useTradeAggregations({
 *   baseAsset: "XLM",
 *   counterAsset: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
 *   resolution: 3600,
 *   start: new Date("2024-01-01T00:00:00Z"),
 *   end: new Date("2024-01-02T00:00:00Z"),
 * })
 */
export function useTradeAggregations({
  baseAsset,
  counterAsset,
  resolution,
  start,
  end,
}: UseTradeAggregationsOptions): UseTradeAggregationsReturn {
  const { network, networkConfig, queryStore } = useStellarContext()

  const resolutionError = useMemo<StellarError | null>(() => {
    if (!isSupportedResolution(resolution)) {
      return createStellarError(
        "VALIDATION_ERROR",
        `Unsupported resolution "${resolution}". Supported resolutions are ${SUPPORTED_RESOLUTIONS.join(
          ", "
        )} seconds.`
      )
    }
    return null
  }, [resolution])

  if (resolutionError) {
    return { data: null, loading: false, error: resolutionError, refetch: () => {} }
  }

  // Round to the resolution boundary so a fresh Date each render yields the
  // same cache key and does not re-fetch.
  const roundedStart = useMemo(() => roundToResolution(start, resolution), [start, resolution])
  const roundedEnd = useMemo(() => roundToResolution(end, resolution), [end, resolution])

  const baseAssetKey = assetToKey(baseAsset)
  const counterAssetKey = assetToKey(counterAsset)

  const queryKey = tradeAggregationsKey(
    networkConfig.horizonUrl,
    network,
    baseAssetKey,
    counterAssetKey,
    resolution,
    roundedStart.toISOString(),
    roundedEnd.toISOString()
  )

  const {
    data,
    loading,
    error: rawError,
    refetch,
  } = useQuery<TradeAggregation[]>({
    queryKey,
    queryFn: async () =>
      fetchTradeAggregations(networkConfig, {
        baseAsset,
        counterAsset,
        resolution,
        start: roundedStart,
        end: roundedEnd,
      }),
    store: queryStore,
  })

  const error = rawError ? toStellarError(rawError) : null

  return { data, loading, error, refetch }
}
