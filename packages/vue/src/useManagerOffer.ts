import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  createOffer as createOfferAction,
  updateOffer as updateOfferAction,
  cancelOffer as cancelOfferAction,
  offlineError,
  onlineManager,
  toStellarError,
  type ManageOfferParams,
  type FeeOptions,
  type TransactionResult,
  type StellarError,
  type SubmissionPhase,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseManageOfferReturn {
  createOffer: (params: ManageOfferParams) => Promise<TransactionResult | null>
  updateOffer: (offerId: string, params: ManageOfferParams) => Promise<TransactionResult | null>
  cancelOffer: (offerId: string, feeOptions?: FeeOptions) => Promise<TransactionResult | null>
  loading: Ref<boolean>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<TransactionResult | null>
  phase: Ref<SubmissionPhase>
  reset: () => void
}
export function useManageOffer(): UseManageOfferReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<TransactionResult | null>(null)
  const phase = ref<SubmissionPhase>("idle")
  let operationId = 0
  let disposed = false
  const isCurrent = (id: number) => !disposed && id === operationId
  async function perform(
    action: (onPhase: (next: SubmissionPhase) => void) => Promise<TransactionResult>
  ): Promise<TransactionResult | null> {
    const id = ++operationId
    // A superseded or reset operation must not move the current phase.
    const onPhase = (next: SubmissionPhase) => {
      if (isCurrent(id)) phase.value = next
    }
    if (!onlineManager.isOnline()) {
      if (isCurrent(id)) {
        error.value = offlineError()
        loading.value = false
      }
      return null
    }
    loading.value = true
    error.value = null
    try {
      const outcome = await action(onPhase)
      if (isCurrent(id)) result.value = outcome
      return outcome
    } catch (caught) {
      const failure = toStellarError(caught)
      if (isCurrent(id)) {
        error.value = failure
        if (failure?.code === "TX_TIMEOUT")
          result.value = { hash: failure.hash ?? "", status: "pending" }
      }
      return null
    } finally {
      if (isCurrent(id)) {
        loading.value = false
        phase.value = "idle"
      }
    }
  }
  const createOffer = (params: ManageOfferParams) =>
    perform(onPhase => createOfferAction({ ...runtime, onPhase }, params))
  const updateOffer = (offerId: string, params: ManageOfferParams) =>
    perform(onPhase => updateOfferAction({ ...runtime, onPhase }, offerId, params))
  const cancelOffer = (offerId: string, feeOptions?: FeeOptions) =>
    perform(onPhase => cancelOfferAction({ ...runtime, onPhase }, offerId, feeOptions))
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
  return { createOffer, updateOffer, cancelOffer, loading, error, result, phase, reset }
}
/**
 * Compatibility spelling retained for the original issue/API name: the same
 * function as `useManageOffer`. React never exported this name.
 *
 * @deprecated Use `useManageOffer`.
 */
export const useManagerOffer = useManageOffer
