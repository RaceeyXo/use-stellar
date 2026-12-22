import { useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import { useQuery } from "../cache"
import { contractDataKey } from "../cache/keys"
import { getContractData } from "../queries/contractData"
import type { ContractDataEntry, ContractDataOptions, UseContractDataReturn } from "../types"

/**
 * Reads a contract storage entry directly, without calling a contract method.
 *
 * Results are cached in the shared QueryStore, so components that read the
 * same entry share one request. A missing entry is `data: null` with no error.
 *
 * @example
 * const { data } = useContractData<number>({
 *   contractId: "CC...",
 *   key: xdr.ScVal.scvSymbol("COUNTER"),
 *   durability: "persistent",
 * })
 * // data?.value, data?.liveUntilLedger
 */
export function useContractData<T = unknown>({
  contractId,
  key,
  durability = "persistent",
  staleTime,
  maxRetries,
}: ContractDataOptions & {
  staleTime?: number
  /**
   * Maximum number of automatic retries on retriable failures (429, 5xx,
   * network errors). Default: 3. Set to 0 to disable.
   */
  maxRetries?: number
}): UseContractDataReturn<T> {
  const { networkConfig, queryStore } = useStellarContext()

  const enabled = Boolean(contractId && key)
  // An object that is not an ScVal has no toXDR; the query function reports it.
  const storageKey = enabled && typeof key.toXDR === "function" ? key.toXDR("base64") : String(key)

  const queryKey = enabled
    ? contractDataKey(
        networkConfig.sorobanUrl,
        networkConfig.network,
        contractId,
        storageKey,
        durability
      )
    : (["contractData", "disabled"] as const)

  const {
    data,
    loading,
    error: rawError,
    refetch,
  } = useQuery<ContractDataEntry<T> | null>({
    queryKey,
    queryFn: () => getContractData<T>(networkConfig, { contractId, key, durability }),
    store: queryStore,
    staleTime,
    enabled,
    maxRetries,
  })

  // Keyed on the raw error's identity, so consumers get a stable object.
  const error = useMemo(() => (rawError ? toStellarError(rawError) : null), [rawError])

  return { data: data ?? null, loading, error, refetch }
}
