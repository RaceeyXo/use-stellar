import { computed, shallowRef, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue"
import {
  fetchOperationsPage,
  normalizeOperation,
  operationsKey,
  toStellarError,
  turnPage,
  type NormalizedOperation,
  type RawOperationRecord,
  type StellarError,
} from "use-stellar/core"
import type { HorizonPage } from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseOperationsOptions {
  /** Account whose operations to list. Defaults to the connected wallet. */
  address?: MaybeRefOrGetter<string | null | undefined>
  /** List the operations of one transaction instead. Wins over `address`. */
  transactionHash?: MaybeRefOrGetter<string | null | undefined>
  limit?: MaybeRefOrGetter<number | undefined>
  order?: MaybeRefOrGetter<"asc" | "desc" | undefined>
  cursor?: MaybeRefOrGetter<string | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  /** Maximum automatic retries on retriable failures. Defaults to 3; 0 disables. */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseOperationsReturn {
  operations: ComputedRef<NormalizedOperation[]>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  /** `true` when `error` is set while `operations` still holds the last good page. */
  isStale: ComputedRef<boolean>
  refetch: () => Promise<void>
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: ComputedRef<boolean>
  hasPrev: ComputedRef<boolean>
}

type Loader = () => Promise<HorizonPage<RawOperationRecord>>

interface PageData {
  operations: NormalizedOperation[]
  hasNext: boolean
  hasPrev: boolean
}

interface PageState {
  identity: string
  operations: NormalizedOperation[] | null
  next: Loader | null
  prev: Loader | null
  hasNext: boolean | null
  hasPrev: boolean | null
  loading: boolean
  error: StellarError | null
}

/**
 * Fetches every operation of an account, or of one transaction, with
 * pagination. Shares the same cached first page as the React `useOperations`.
 */
export function useOperations(options: UseOperationsOptions = {}): UseOperationsReturn {
  const runtime = useStellarRuntime()

  const resolvedAddress = computed(() => {
    const value =
      options.address === undefined ? runtime.walletAddress.value : toValue(options.address)
    return value?.trim() || null
  })
  const transactionHash = computed(() => toValue(options.transactionHash)?.trim() || null)
  const limit = computed(() => toValue(options.limit) ?? 10)
  const order = computed(() => toValue(options.order) ?? "desc")
  const cursor = computed(() => toValue(options.cursor))
  const scope = computed(() => (transactionHash.value ? "transaction" : "account"))
  const scopeId = computed(() => transactionHash.value || resolvedAddress.value)
  const enabled = computed(() => Boolean(scopeId.value))

  const identity = computed(() =>
    enabled.value
      ? JSON.stringify([
          runtime.networkConfig.horizonUrl,
          runtime.network,
          scope.value,
          scopeId.value,
          limit.value,
          order.value,
          cursor.value ?? "",
        ])
      : null
  )

  const pageState = shallowRef<PageState | null>(null)
  const nav = computed(() =>
    pageState.value && pageState.value.identity === identity.value ? pageState.value : null
  )
  const requestRef = shallowRef(0)

  const query = useQuery<PageData>({
    store: runtime.queryStore,
    queryKey: () =>
      enabled.value
        ? operationsKey(
            runtime.networkConfig.horizonUrl,
            runtime.network,
            scope.value as "account" | "transaction",
            scopeId.value!,
            limit.value,
            order.value,
            cursor.value
          )
        : (["operations", "disabled"] as const),
    queryFn: async () => {
      const id = identity.value!
      const page = await fetchOperationsPage(runtime.networkConfig, {
        address: resolvedAddress.value,
        transactionHash: transactionHash.value,
        limit: limit.value,
        order: order.value,
        cursor: cursor.value,
      })

      pageState.value = {
        identity: id,
        operations: page.records,
        next: page.nextCursor,
        prev: page.prevCursor,
        hasNext: page.hasNext,
        hasPrev: page.hasPrev,
        loading: false,
        error: null,
      }

      return { operations: page.records, hasNext: page.hasNext, hasPrev: page.hasPrev }
    },
    enabled: () => enabled.value,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })

  async function navigate(direction: "next" | "prev"): Promise<void> {
    const state = nav.value
    const id = identity.value
    const load = direction === "next" ? state?.next : state?.prev
    if (!id || !load) return

    const fetchId = ++requestRef.value
    pageState.value = {
      identity: id,
      operations: state?.operations ?? null,
      next: state?.next ?? null,
      prev: state?.prev ?? null,
      hasNext: state?.hasNext ?? null,
      hasPrev: state?.hasPrev ?? null,
      loading: true,
      error: null,
    }

    try {
      const { page, records, hasNext, hasPrev } = await turnPage(load, direction, limit.value)
      if (fetchId !== requestRef.value || identity.value !== id) return
      const ops = records.map(normalizeOperation)
      pageState.value = {
        identity: id,
        operations: ops.length === 0 ? (pageState.value?.operations ?? ops) : ops,
        next: () => page.next(),
        prev: () => page.prev(),
        hasNext,
        hasPrev,
        loading: false,
        error: null,
      }
    } catch (err) {
      if (fetchId !== requestRef.value || identity.value !== id) return
      const stellarError = toStellarError(err)
      if (!stellarError) return
      pageState.value = {
        identity: id,
        operations: [],
        next: state?.next ?? null,
        prev: state?.prev ?? null,
        hasNext: state?.hasNext ?? null,
        hasPrev: state?.hasPrev ?? null,
        loading: false,
        error: stellarError,
      }
    }
  }

  const error = computed<StellarError | null>(
    () => nav.value?.error ?? (query.error.value ? toStellarError(query.error.value) : null)
  )
  const operations = computed(() => nav.value?.operations ?? query.data.value?.operations ?? [])

  return {
    operations,
    loading: computed(() => Boolean(nav.value?.loading) || query.loading.value),
    error,
    isStale: computed(() => error.value !== null && operations.value.length > 0),
    refetch: async () => {
      requestRef.value += 1
      pageState.value = null
      await query.refetch()
    },
    fetchNext: () => navigate("next"),
    fetchPrev: () => navigate("prev"),
    hasNext: computed(() => nav.value?.hasNext ?? query.data.value?.hasNext ?? false),
    hasPrev: computed(() => nav.value?.hasPrev ?? query.data.value?.hasPrev ?? false),
  }
}
