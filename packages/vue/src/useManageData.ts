import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  manageData as manageDataAction,
  offlineError,
  onlineManager,
  toStellarError,
  type FeeOptions,
  type ManageDataOptions,
  type StellarError,
  type SubmissionPhase,
  type TransactionResult,
} from "use-stellar/core"
import { actionRuntime, useStellarRuntime } from "./plugin"

export interface UseManageDataReturn {
  setData: (name: string, value: string, fee?: FeeOptions) => Promise<TransactionResult>
  removeData: (name: string, fee?: FeeOptions) => Promise<TransactionResult>
  loading: Ref<boolean>
  phase: Ref<SubmissionPhase>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<TransactionResult | null>
  reset: () => void
}

export function useManageData(): UseManageDataReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const phase = ref<SubmissionPhase>("idle")
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<TransactionResult | null>(null)
  let operationId = 0
  let disposed = false
  const isCurrent = (id: number) => !disposed && id === operationId

  async function run(options: ManageDataOptions): Promise<TransactionResult> {
    const id = ++operationId
    loading.value = true
    error.value = null
    result.value = null
    try {
      // Through the catch below, so `error` is set as the React hook sets it.
      if (!onlineManager.isOnline()) throw offlineError()
      const outcome = await manageDataAction(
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

  const setData = (name: string, value: string, fee?: FeeOptions) => run({ ...fee, name, value })
  const removeData = (name: string, fee?: FeeOptions) => run({ ...fee, name, value: null })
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
  return { setData, removeData, loading, phase, error, result, reset }
}
