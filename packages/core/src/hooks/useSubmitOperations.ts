import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { submitOperations } from "../actions/submitOperations"
import { toStellarError } from "../errors"
import { useOnlineSignal } from "./internal/useOnlineSignal"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import type {
  SubmitOperationsError,
  SubmitOperationsOptions,
  TransactionResult,
  UseSubmitOperationsReturn,
} from "../types"

/**
 * Sends up to 100 SDK operations in one transaction, with one signature. All
 * of them succeed or none do.
 *
 * @returns `{ submit, loading, phase, error, result, reset }`
 *
 * @example
 * const { submit } = useSubmitOperations()
 * await submit({
 *   operations: [
 *     Operation.payment({ destination: alice, asset: Asset.native(), amount: "5" }),
 *     Operation.payment({ destination: bob, asset: Asset.native(), amount: "5" }),
 *   ],
 * })
 */
export function useSubmitOperations(): UseSubmitOperationsReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<SubmitOperationsError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()
  useOnlineSignal()

  const submit = useCallback(
    async (options: SubmitOperationsOptions): Promise<TransactionResult> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await submitOperations(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
        return outcome
      } catch (caught) {
        const stellarError = toStellarError(caught)
        setError(stellarError)
        if (stellarError?.code === "TX_TIMEOUT") {
          setResult({ hash: stellarError.hash ?? "", status: "pending" })
        }
        throw stellarError ?? caught
      } finally {
        setLoading(false)
        end()
      }
    },
    [network, networkConfig, wallet, queryStore, transactionTimeout, begin]
  )

  const reset = useCallback(() => {
    setLoading(false)
    setError(null)
    setResult(null)
    resetPhase()
  }, [resetPhase])

  return { submit, loading, phase, error, result, reset }
}
