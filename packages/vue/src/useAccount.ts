import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  accountKey,
  fetchAccount,
  toStellarError,
  type AccountInfo,
  type StellarError,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseAccountOptions {
  /** Defaults to the runtime wallet address. Null or empty input keeps the query idle. */
  address?: MaybeRefOrGetter<string | null | undefined>
  /** Override the provider-level time before cached account data becomes stale (ms). */
  staleTime?: MaybeRefOrGetter<number | undefined>
  /** Override the number of retries after a rate limit (429). Set to 0 to disable retries. */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseAccountReturn {
  account: ComputedRef<AccountInfo | null>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  /** True when account data is still available after a failed refresh. */
  isStale: ComputedRef<boolean>
  refetch: () => Promise<void>
}

/** Reads an account from the same cache entry as useBalance and React useAccount. */
export function useAccount(options: UseAccountOptions = {}): UseAccountReturn {
  const runtime = useStellarRuntime()
  const address = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const request = computed(() => {
    const requestedAddress = address.value
    const { networkConfig } = runtime
    return {
      key: requestedAddress
        ? accountKey(networkConfig.horizonUrl, networkConfig.network, requestedAddress)
        : (["account", "disabled"] as const),
      fetch: () => fetchAccount(networkConfig, { address: requestedAddress! }),
    }
  })

  const query = useQuery({
    store: runtime.queryStore,
    queryKey: () => request.value.key,
    get queryFn() {
      // A retry must use the same address as the cache entry that started it.
      return request.value.fetch
    },
    enabled: () => address.value !== null,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })
  const account = computed(() => query.data.value)
  const error = computed(() => (query.error.value ? toStellarError(query.error.value) : null))

  return {
    account,
    loading: computed(() => query.loading.value),
    error,
    isStale: computed(() => account.value !== null && error.value !== null),
    refetch: query.refetch,
  }
}
