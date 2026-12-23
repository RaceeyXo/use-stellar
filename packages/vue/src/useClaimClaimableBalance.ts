import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  claimClaimableBalance as claimClaimableBalanceAction,
  isClaimSubmissionFailure,
  offlineError,
  onlineManager,
  toStellarError,
  type ClaimClaimableBalanceOptions,
  type StellarError,
  type SubmissionPhase,
  type TransactionResult,
} from "use-stellar/core"
import { actionRuntime, useStellarRuntime } from "./plugin"

export interface UseClaimClaimableBalanceReturn {
  claim: (options: ClaimClaimableBalanceOptions) => Promise<TransactionResult | null>
  loading: Ref<boolean>
  phase: Ref<SubmissionPhase>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<TransactionResult | null>
  reset: () => void
}

export function useClaimClaimableBalance(): UseClaimClaimableBalanceReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const phase = ref<SubmissionPhase>("idle")
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<TransactionResult | null>(null)
  let operationId = 0
  let disposed = false
  const isCurrent = (id: number) => !disposed && id === operationId

  async function claim(options: ClaimClaimableBalanceOptions): Promise<TransactionResult | null> {
    const id = ++operationId
    loading.value = true
    error.value = null
    result.value = null
    try {
      // Through the catch below, so `error` is set as the React hook sets it.
      if (!onlineManager.isOnline()) throw offlineError()
      const outcome = await claimClaimableBalanceAction(
        { ...actionRuntime(runtime), onPhase: next => isCurrent(id) && (phase.value = next) },
        options
      )
      if (isCurrent(id)) result.value = outcome
      return outcome
    } catch (caught) {
      const failure = toStellarError(caught)
      if (isCurrent(id)) {
        if (isClaimSubmissionFailure(caught))
          result.value = { hash: failure?.hash ?? "", status: "failed" }
        else if (failure?.code === "TX_TIMEOUT" && failure.hash)
          result.value = { hash: failure.hash, status: "pending" }
        error.value = failure
      }
      return null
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
  return { claim, loading, phase, error, result, reset }
}
