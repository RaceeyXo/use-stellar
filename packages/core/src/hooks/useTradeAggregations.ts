import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { tradeAggregationsKey } from "../cache/keys"
import { createStellarError, toStellarError } from "../errors"
import { assetToKey } from "../queries/trades"
import { fetchTradeAggregations, roundTradeAggregationRange } from "../queries/tradeAggregations"
import type {
  StellarError,
  TradeAggregation,
  UseTradeAggregationsOptions,
  UseTradeAggregationsReturn,
} from "../types"

function rangeOrError(
  start: UseTradeAggregationsOptions["start"],
  end: UseTradeAggregationsOptions["end"],
  resolution: UseTradeAggregationsOptions["resolution"]
): { start: number; end: number } | StellarError {
  try {
    return roundTradeAggregationRange(start, end, resolution)
  } catch (err) {
    return toStellarError(err) ?? createStellarError("VALIDATION_ERROR", String(err))
  }
}

/**
 * Loads OHLCV buckets for a market from Horizon's `/trade_aggregations`, for
 * charts. Components asking for the same market, resolution and range share
 * one request.
 *
 * The range is rounded out to whole buckets before it becomes the cache key,
 * so passing `new Date()` on every render does not start a new request.
 * Prices and volumes stay strings. Periods with no trades have no bucket.
 *
 * A resolution Horizon does not support is a type error, and at runtime a
 * `VALIDATION_ERROR`, as is an invalid or reversed range.
 *
 * @example
 * const { data } = useTradeAggregations({
 *   baseAsset: "XLM",
 *   counterAsset: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
 *   resolution: 3600,
 *   start: Date.now() - 24 * 60 * 60 * 1000,
 *   end: Date.now(),
 * })
 */
export function useTradeAggregations({
  baseAsset,
  counterAsset,
  resolution,
  start,
  end,
  enabled = true,
}: UseTradeAggregationsOptions): UseTradeAggregationsReturn {
  const { network, networkConfig, queryStore } = useStellarContext()

  const range = rangeOrError(start, end, resolution)
  const rangeError = "code" in range ? range : null
  const valid = rangeError ? null : (range as { start: number; end: number })

  const queryKey = valid
    ? tradeAggregationsKey(
        networkConfig.horizonUrl,
        network,
        assetToKey(baseAsset),
        assetToKey(counterAsset),
        resolution,
        valid.start,
        valid.end
      )
    : (["tradeAggregations", "disabled"] as const)

  const { data, loading, error, refetch } = useQuery<TradeAggregation[]>({
    queryKey,
    queryFn: () =>
      fetchTradeAggregations(networkConfig, {
        baseAsset,
        counterAsset,
        resolution,
        start: valid!.start,
        end: valid!.end,
      }),
    store: queryStore,
    enabled: enabled && valid !== null,
  })

  return {
    data: rangeError ? null : data,
    loading: rangeError ? false : loading,
    error: rangeError ?? (error ? toStellarError(error) : null),
    refetch,
  }
}
