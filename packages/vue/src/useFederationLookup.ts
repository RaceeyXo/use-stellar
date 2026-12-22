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
  /**
   * A federation address, `name*domain`. Omitted, `null` or empty keeps the
   * lookup idle. There is no default: the wallet address is an account ID,
   * which federation cannot resolve. Same contract as the React hook.
   */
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
  const address = computed(() => toValue(options.address)?.trim() || null)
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
      return validationError.value
    }),
    refetch: query.refetch,
  }
}
