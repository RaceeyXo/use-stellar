import {
  computed,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
  type ShallowRef,
} from "vue"
import {
  depositLiquidity,
  fetchLiquidityPool,
  isLiquidityPoolSubmissionFailure,
  liquidityPoolKey,
  toStellarError,
  withdrawLiquidity,
  type LiquidityPool,
  type LiquidityPoolDepositOptions,
  type LiquidityPoolWithdrawOptions,
  type StellarError,
  type TransactionResult,
  type SubmissionPhase,
} from "use-stellar/core"
import { useQuery } from "./internal/useQuery"
import { useStellarRuntime } from "./plugin"

export interface UseLiquidityPoolOptions {
  /** The pool id (64 hex characters). Reactive; an empty value disables the query. */
  poolId: MaybeRefOrGetter<string | null | undefined>
  staleTime?: MaybeRefOrGetter<number | undefined>
  /** Retries after a rate limit (429), honouring `Retry-After`. Defaults to 3; 0 disables retrying. */
  maxRetries?: MaybeRefOrGetter<number | undefined>
}

export interface UseLiquidityPoolReturn {
  pool: ComputedRef<LiquidityPool | null>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  refetch: () => Promise<void>
}

/**
 * Fetches a single AMM liquidity pool by id — the Vue counterpart of the React
 * `useLiquidityPool` hook, through the same core query, so the request, the
 * mapped data and the error codes are identical.
 *
 * Requests go through the runtime's shared query store: two composables asking
 * for the same pool share one request, and nothing is fetched during SSR.
 *
 * @example
 * const { pool, loading, error } = useLiquidityPool({ poolId })
 */
export function useLiquidityPool(options: UseLiquidityPoolOptions): UseLiquidityPoolReturn {
  const runtime = useStellarRuntime()
  const poolId = computed(() => toValue(options.poolId)?.trim() || null)

  const query = useQuery({
    store: runtime.queryStore,
    queryKey: () =>
      liquidityPoolKey(
        runtime.networkConfig.horizonUrl,
        runtime.networkConfig.network,
        poolId.value ?? ""
      ),
    queryFn: () => fetchLiquidityPool(runtime.networkConfig, { poolId: poolId.value! }),
    enabled: () => poolId.value !== null,
    staleTime: options.staleTime,
    maxRetries: options.maxRetries,
  })

  return {
    pool: computed(() => query.data.value),
    loading: computed(() => query.loading.value),
    error: computed(() => query.error.value as StellarError | null),
    refetch: query.refetch,
  }
}

export interface UseLiquidityPoolActionsReturn {
  deposit: (options: LiquidityPoolDepositOptions) => Promise<TransactionResult | null>
  withdraw: (options: LiquidityPoolWithdrawOptions) => Promise<TransactionResult | null>
  loading: Ref<boolean>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<TransactionResult | null>
  phase: Ref<SubmissionPhase>
  reset: () => void
}

/**
 * Deposits into and withdraws from an AMM liquidity pool — the Vue counterpart
 * of the React `useLiquidityPoolActions` hook, through the same core actions.
 *
 * Like the React hook, `deposit`/`withdraw` never throw: a failure resolves to
 * `null` and is reported through `error`. A submission Horizon rejected also
 * records `result` as `{ hash, status: "failed" }`. Only the latest call writes
 * the refs, so a slow earlier call cannot overwrite a newer one. On success the
 * account and pool queries in the shared store are invalidated.
 */
export function useLiquidityPoolActions(): UseLiquidityPoolActionsReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<TransactionResult | null>(null)
  const phase = ref<SubmissionPhase>("idle")
  let operationId = 0
  let disposed = false

  const isCurrent = (id: number): boolean => !disposed && id === operationId

  async function run(
    action: (onPhase: (next: SubmissionPhase) => void) => Promise<TransactionResult>
  ): Promise<TransactionResult | null> {
    const id = ++operationId
    // A superseded or reset operation must not move the current phase.
    const onPhase = (next: SubmissionPhase) => {
      if (isCurrent(id)) phase.value = next
    }
    loading.value = true
    error.value = null

    try {
      const outcome = await action(onPhase)
      if (isCurrent(id)) result.value = outcome
      return outcome
    } catch (caught) {
      if (isCurrent(id)) {
        const stellarError = toStellarError(caught)
        if (isLiquidityPoolSubmissionFailure(caught)) {
          result.value = { hash: (caught as StellarError).hash ?? "", status: "failed" }
        } else if (stellarError?.code === "TX_TIMEOUT" && stellarError.hash) {
          // A 504: the outcome is unknown, so record the hash to poll with
          // useTransaction, as the other write composables do.
          result.value = { hash: stellarError.hash, status: "pending" }
        }
        error.value = stellarError
      }
      return null
    } finally {
      if (isCurrent(id)) {
        loading.value = false
        phase.value = "idle"
      }
    }
  }

  const deposit = (options: LiquidityPoolDepositOptions) =>
    run(onPhase => depositLiquidity({ ...runtime, onPhase }, options))

  const withdraw = (options: LiquidityPoolWithdrawOptions) =>
    run(onPhase => withdrawLiquidity({ ...runtime, onPhase }, options))

  function reset(): void {
    operationId += 1
    loading.value = false
    error.value = null
    result.value = null
    phase.value = "idle"
  }

  onScopeDispose(() => {
    disposed = true
    operationId += 1
  })

  return { deposit, withdraw, loading, error, result, phase, reset }
}
