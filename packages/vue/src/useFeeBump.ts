import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  feeBump as feeBumpAction,
  offlineError,
  onlineManager,
  toStellarError,
  type FeeBumpOptions,
  type FeeBumpResult,
  type StellarError,
  type SubmissionPhase,
} from "use-stellar/core"
import { actionRuntime, useStellarRuntime } from "./plugin"

export interface UseFeeBumpReturn {
  feeBump: (options: FeeBumpOptions) => Promise<FeeBumpResult>
  loading: Ref<boolean>
  phase: Ref<SubmissionPhase>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<FeeBumpResult | null>
  reset: () => void
}

export function useFeeBump(): UseFeeBumpReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const phase = ref<SubmissionPhase>("idle")
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<FeeBumpResult | null>(null)
  let operationId = 0
  let disposed = false
  const isCurrent = (id: number) => !disposed && id === operationId

  async function feeBump(options: FeeBumpOptions): Promise<FeeBumpResult> {
    const id = ++operationId
    loading.value = true
    error.value = null
    result.value = null
    try {
      // Through the catch below, so `error` is set as the React hook sets it.
      if (!onlineManager.isOnline()) throw offlineError()
      const outcome = await feeBumpAction(
        { ...actionRuntime(runtime), onPhase: next => isCurrent(id) && (phase.value = next) },
        options
      )
      if (isCurrent(id)) result.value = outcome
      return outcome
    } catch (caught) {
      const failure = toStellarError(caught)
      if (isCurrent(id)) {
        error.value = failure
        if (failure?.code === "TX_TIMEOUT") {
          const { innerHash } = failure as StellarError & { innerHash?: string }
          result.value = {
            hash: failure.hash ?? "",
            innerHash: innerHash ?? "",
            status: "pending",
          }
        }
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
  return { feeBump, loading, phase, error, result, reset }
}
