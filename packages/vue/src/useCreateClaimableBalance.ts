import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  createClaimableBalance as createClaimableBalanceAction,
  isBrowser,
  offlineError,
  onlineManager,
  toStellarError,
  type CreateClaimableBalanceOptions,
  type CreateClaimableBalanceResult,
  type StellarError,
  type SubmissionPhase,
  type TransactionResult,
} from "use-stellar/core"
import { actionRuntime, useStellarRuntime } from "./plugin"

export interface UseCreateClaimableBalanceReturn {
  createClaimableBalance: (
    options: CreateClaimableBalanceOptions
  ) => Promise<CreateClaimableBalanceResult>
  loading: Ref<boolean>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<CreateClaimableBalanceResult | TransactionResult | null>
  phase: Ref<SubmissionPhase>
  reset: () => void
}

export function useCreateClaimableBalance(): UseCreateClaimableBalanceReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<CreateClaimableBalanceResult | TransactionResult | null>(null)
  const phase = ref<SubmissionPhase>("idle")
  let operationId = 0
  let disposed = false
  const isCurrent = (id: number) => !disposed && id === operationId

  async function createClaimableBalance(
    options: CreateClaimableBalanceOptions
  ): Promise<CreateClaimableBalanceResult> {
    if (!isBrowser()) throw new Error("SSR not supported")
    const id = ++operationId
    loading.value = true
    error.value = null
    result.value = null
    try {
      // Through the catch below, so `error` is set as the React hook sets it.
      if (!onlineManager.isOnline()) throw offlineError()
      const outcome = await createClaimableBalanceAction(
        { ...actionRuntime(runtime), onPhase: next => isCurrent(id) && (phase.value = next) },
        options
      )
      if (isCurrent(id)) result.value = outcome
      return outcome
    } catch (caught) {
      const failure = toStellarError(caught)
      if (isCurrent(id)) {
        error.value = failure
        if (failure?.code === "TX_TIMEOUT")
          result.value = { hash: failure.hash ?? "", status: "pending" }
      }
      throw failure ?? caught
    } finally {
      if (isCurrent(id)) {
        loading.value = false
        phase.value = "idle"
      }
    }
  }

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
  return { createClaimableBalance, loading, error, result, phase, reset }
}
