import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError, type StellarError } from "../errors"
import { restoreContractData } from "../actions/sorobanRestore"
import { useOnlineSignal } from "./internal/useOnlineSignal"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import type { SorobanRestoreOptions, TransactionResult, UseSorobanRestoreReturn } from "../types"

/**
 * Restores archived contract data after `useSorobanWrite`'s `invoke()` fails
 * with `RESTORE_PREAMBLE_REQUIRED`. It asks for its own signature and fee, so
 * call it only once the user has agreed, then call `invoke()` again.
 *
 * @returns `{ restore, loading, phase, error, result, reset }`
 *
 * @example
 * const { invoke, error } = useSorobanWrite()
 * const { restore } = useSorobanRestore()
 * if (error?.code === "RESTORE_PREAMBLE_REQUIRED") {
 *   await restore(error)
 *   await invoke(call)
 * }
 */
export function useSorobanRestore(): UseSorobanRestoreReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()
  useOnlineSignal()

  const restore = useCallback(
    async (cause: StellarError, options?: SorobanRestoreOptions): Promise<TransactionResult> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await restoreContractData(
          { network, networkConfig, wallet, queryStore, onPhase },
          cause,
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
    [network, networkConfig, wallet, queryStore, begin]
  )

  const reset = useCallback(() => {
    setLoading(false)
    setError(null)
    setResult(null)
    resetPhase()
  }, [resetPhase])

  return { restore, loading, phase, error, result, reset }
}
