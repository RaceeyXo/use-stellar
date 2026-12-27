import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  accountKey,
  fetchAccount,
  isValidStellarAddress,
  toStellarError,
  type StellarError,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export type AccountExistsReason = "exists" | "not_funded" | "invalid_format" | "idle"

export interface UseAccountExistsOptions {
  /** Omitted: the connected wallet. `null` or `""` keeps the composable idle. */
  address?: MaybeRefOrGetter<string | null | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseAccountExistsReturn {
  exists: ComputedRef<boolean | null>
  reason: ComputedRef<AccountExistsReason>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
}

/**
 * Whether an address is funded. A missing account is `exists: false`, not an error.
 * Reads the same cache entry as useAccount and useBalance (one `fetchAccount`
 * under `accountKey`), so they share one request and one data shape.
 */
export function useAccountExists(options: UseAccountExistsOptions = {}): UseAccountExistsReturn {
  const runtime = useStellarRuntime()
  const address = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const formatValid = computed(() => !address.value || isValidStellarAddress(address.value))

  const query = useQuery({
    store: runtime.queryStore,
    queryKey: () =>
      address.value && formatValid.value
        ? accountKey(runtime.networkConfig.horizonUrl, runtime.networkConfig.network, address.value)
        : (["accountExists", "disabled"] as const),
    queryFn: () => fetchAccount(runtime.networkConfig, { address: address.value! }),
    enabled: () => address.value !== null && formatValid.value,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })
  const queryError = computed(() => (query.error.value ? toStellarError(query.error.value) : null))
  const notFunded = computed(() => queryError.value?.code === "ACCOUNT_NOT_FOUND")

  return {
    exists: computed(() => {
      if (!address.value) return null
      if (!formatValid.value) return false
      if (notFunded.value) return false
      return query.data.value ? true : null
    }),
    reason: computed(() => {
      if (!address.value) return "idle"
      if (!formatValid.value) return "invalid_format"
      if (notFunded.value) return "not_funded"
      return query.data.value ? "exists" : "idle"
    }),
    loading: computed(() => (address.value && formatValid.value ? query.loading.value : false)),
    error: computed(() => {
      if (!address.value || !formatValid.value || notFunded.value) return null
      return queryError.value
    }),
    refetch: query.refetch,
  }
}
