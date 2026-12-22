import { useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import {
  createOffer as createOfferAction,
  updateOffer as updateOfferAction,
  cancelOffer as cancelOfferAction,
} from "../actions/manageOffer"
import { toStellarError, type StellarError } from "../errors"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import type {
  TransactionResult,
  ManageOfferParams,
  FeeOptions,
  UseManageOfferReturn,
  SubmissionPhase,
} from "../types"

export function useManageOffer(): UseManageOfferReturn {
  const runtime = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()
  async function perform(
    action: (onPhase: (next: SubmissionPhase) => void) => Promise<TransactionResult>
  ): Promise<TransactionResult | null> {
    setLoading(true)
    setError(null)
    const { onPhase, end } = begin()
    try {
      const outcome = await action(onPhase)
      setResult(outcome)
      return outcome
    } catch (caught) {
      const failure = toStellarError(caught)
      setError(failure)
      if (failure?.code === "TX_TIMEOUT") setResult({ hash: failure.hash ?? "", status: "pending" })
      return null
    } finally {
      setLoading(false)
      end()
    }
  }
  const createOffer = (params: ManageOfferParams) =>
    perform(onPhase => createOfferAction({ ...runtime, onPhase }, params))
  const updateOffer = (offerId: string, params: ManageOfferParams) =>
    perform(onPhase => updateOfferAction({ ...runtime, onPhase }, offerId, params))
  const cancelOffer = (offerId: string, feeOptions?: FeeOptions) =>
    perform(onPhase => cancelOfferAction({ ...runtime, onPhase }, offerId, feeOptions))
  const reset = () => {
    setError(null)
    setResult(null)
    setLoading(false)
    resetPhase()
  }
  return { createOffer, updateOffer, cancelOffer, loading, error, result, phase, reset }
}
