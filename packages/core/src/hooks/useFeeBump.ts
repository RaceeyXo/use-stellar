import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { feeBump as feeBumpAction } from "../actions/feeBump"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import { toStellarError, type StellarError } from "../errors"
import type { FeeBumpOptions, FeeBumpResult, UseFeeBumpReturn } from "../types"

/**
 * Wraps a signed transaction in a fee-bump transaction that the connected
 * wallet pays for, then submits it. Use it to sponsor a user's fee, or to
 * rescue a transaction stuck because its fee was too low.
 *
 * @returns `{ feeBump, loading, phase, error, result, reset }`
 *
 * @example
 * const { feeBump } = useFeeBump()
 * const { hash, innerHash } = await feeBump({ innerXdr: signedXdr, fee: "1000" })
 */
export function useFeeBump(): UseFeeBumpReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<FeeBumpResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const feeBump = useCallback(
    async (options: FeeBumpOptions): Promise<FeeBumpResult> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await feeBumpAction(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
        return outcome
      } catch (caught) {
        const stellarError = toStellarError(caught)
        setError(stellarError)
        if (stellarError?.code === "TX_TIMEOUT") {
          const { innerHash } = stellarError as StellarError & { innerHash?: string }
          setResult({
            hash: stellarError.hash ?? "",
            innerHash: innerHash ?? "",
            status: "pending",
          })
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

  return { feeBump, loading, phase, error, result, reset }
}
