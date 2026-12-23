import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  contractDataKey,
  getContractData,
  toStellarError,
  type ContractDataEntry,
  type StellarError,
} from "use-stellar/core"
import type { xdr } from "@stellar/stellar-sdk"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseContractDataOptions {
  contractId: MaybeRefOrGetter<string | undefined>
  key: MaybeRefOrGetter<xdr.ScVal | undefined>
  durability?: MaybeRefOrGetter<"temporary" | "persistent" | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  /** Maximum automatic retries on retriable failures. Defaults to 3; 0 disables. */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseContractDataReturn<T = unknown> {
  data: ComputedRef<ContractDataEntry<T> | null>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
}

/**
 * Reads a contract storage entry directly, without calling a contract method.
 * Shares the same cached query as the React `useContractData` hook.
 */
export function useContractData<T = unknown>(
  options: UseContractDataOptions
): UseContractDataReturn<T> {
  const runtime = useStellarRuntime()

  const contractId = computed(() => toValue(options.contractId))
  const key = computed(() => toValue(options.key))
  const durability = computed(() => toValue(options.durability) ?? "persistent")
  const enabled = computed(() => Boolean(contractId.value && key.value))
  const storageKey = computed(() => {
    const k = key.value
    if (!enabled.value || !k) return ""
    return typeof k.toXDR === "function" ? k.toXDR("base64") : String(k)
  })

  const query = useQuery<ContractDataEntry<T> | null>({
    store: runtime.queryStore,
    queryKey: () =>
      enabled.value
        ? contractDataKey(
            runtime.networkConfig.sorobanUrl,
            runtime.networkConfig.network,
            contractId.value!,
            storageKey.value,
            durability.value
          )
        : (["contractData", "disabled"] as const),
    queryFn: () =>
      getContractData<T>(runtime.networkConfig, {
        contractId: contractId.value!,
        key: key.value!,
        durability: durability.value,
      }),
    enabled: () => enabled.value,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })

  const error = computed(() => (query.error.value ? toStellarError(query.error.value) : null))

  return {
    data: computed(() => (query.data.value as ContractDataEntry<T> | null) ?? null),
    loading: computed(() => query.loading.value),
    error,
    refetch: query.refetch,
  }
}
