import { computed, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  claimableBalanceKey,
  fetchClaimableBalancePage,
  type ClaimableBalance,
  type ClaimableBalancePage,
  type StellarError,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseClaimableBalanceOptions {
  address?: MaybeRefOrGetter<string | null | undefined>
  limit?: MaybeRefOrGetter<number | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  maxRetries?: MaybeRefOrGetter<number | undefined>
}
export interface UseClaimableBalanceReturn {
  balances: ComputedRef<ClaimableBalance[]>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: ComputedRef<boolean>
  hasPrev: ComputedRef<boolean>
}

export function useClaimableBalance(options: UseClaimableBalanceOptions = {}): UseClaimableBalanceReturn {
  const runtime = useStellarRuntime()
  const address = computed(() => {
    const value = options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const limit = computed(() => toValue(options.limit) ?? 10)
  const page = shallowRef<ClaimableBalancePage | null>(null)
  const navigating = shallowRef(false)
  const query = useQuery<ClaimableBalancePage>({
    store: runtime.queryStore,
    queryKey: () => claimableBalanceKey(runtime.networkConfig.horizonUrl, runtime.network, address.value ?? "", limit.value),
    queryFn: () => fetchClaimableBalancePage(runtime.networkConfig, { address: address.value!, limit: limit.value }),
    enabled: () => address.value !== null,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })
  watch(() => [runtime.networkConfig.horizonUrl, runtime.network, address.value, limit.value], () => { page.value = null })
  const current = computed(() => page.value ?? query.data.value)
  const navigate = async (direction: "next" | "prev") => {
    const loader = direction === "next" ? current.value?.next : current.value?.prev
    if (!loader) return
    navigating.value = true
    try { page.value = await loader() } finally { navigating.value = false }
  }
  return {
    balances: computed(() => current.value?.balances ?? []),
    loading: computed(() => query.loading.value || navigating.value),
    error: computed(() => query.error.value as StellarError | null),
    refetch: async () => { page.value = null; await query.refetch() },
    fetchNext: () => navigate("next"),
    fetchPrev: () => navigate("prev"),
    hasNext: computed(() => current.value?.hasNext ?? false),
    hasPrev: computed(() => current.value?.hasPrev ?? false),
  }
}
