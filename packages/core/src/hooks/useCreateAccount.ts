import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { isBrowser } from "../utils"
import { createAccount as createAccountAction } from "../actions/createAccount"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import { toStellarError, type StellarError } from "../errors"
import type { UseCreateAccountReturn, CreateAccountOptions, TransactionResult } from "../types"

export function useCreateAccount(): UseCreateAccountReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const createAccount = useCallback(
    async (options: CreateAccountOptions) => {
      if (!isBrowser()) return Promise.reject(new Error("SSR not supported"))
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await createAccountAction(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
        return outcome
      } catch (caught) {
        const stellarError = toStellarError(caught)
        setError(stellarError)
        if (stellarError?.code === "TX_TIMEOUT")
          setResult({ hash: stellarError.hash ?? "", status: "pending" })
        throw stellarError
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
  return { createAccount, loading, error, result, phase, reset }
}
