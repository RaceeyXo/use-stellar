import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  federationKey,
  fetchFederationLookup,
  toStellarError,
  validateFederationAddress,
  type FederationRecord,
  type StellarError,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseFederationLookupOptions {
  /** An explicit empty value disables lookup. If omitted, uses a federated watch address. */
  address?: MaybeRefOrGetter<string | null | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseFederationLookupReturn {
  record: ComputedRef<FederationRecord | null>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
}

export function useFederationLookup(
  options: UseFederationLookupOptions = {}
): UseFederationLookupReturn {
  const runtime = useStellarRuntime()
  const address = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const validationError = computed(() =>
    address.value === null ? null : validateFederationAddress(address.value)
  )
  const addressToLookup = computed(() => (validationError.value ? null : address.value))
  const query = useQuery({
    store: runtime.queryStore,
    queryKey: () =>
      addressToLookup.value ? federationKey(addressToLookup.value) : ["federation", "disabled"],
    get queryFn() {
      // Keep the address paired with its cache key throughout an in-flight retry.
      const requestedAddress = addressToLookup.value!
      return () => fetchFederationLookup({ address: requestedAddress })
    },
    enabled: () => addressToLookup.value !== null,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })

  return {
    record: computed(() => (addressToLookup.value ? query.data.value : null)),
    loading: computed(() => addressToLookup.value !== null && query.loading.value),
    error: computed(() => {
      if (addressToLookup.value) return query.error.value ? toStellarError(query.error.value) : null
      return options.address === undefined ? null : validationError.value
    }),
    refetch: query.refetch,
  }
}
