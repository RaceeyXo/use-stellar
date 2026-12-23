import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import {
  removeTrustline,
  RemoveTrustlineAbortedError,
  isPreflightError,
} from "../actions/removeTrustline"
import type {
  RemoveTrustlineOptions,
  TransactionResult,
  StellarError,
  UseRemoveTrustlineReturn,
  SubmissionPhase,
} from "../types"

/**
 * Removes a trustline for an issued asset, freeing the XLM reserve it locks.
 *
 * The account is read first: a trustline that still holds a balance or is
 * committed to open offers is refused before the wallet opens, and a missing
 * trustline fails with `NO_TRUSTLINE`.
 *
 * @returns `{ removeTrustline, loading, phase, error, result, reset }`
 *
 * @example
 * const { removeTrustline, loading } = useRemoveTrustline()
 * await removeTrustline({ asset: { code: "USDC", issuer: "G..." } })
 */
export function useRemoveTrustline(): UseRemoveTrustlineReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()

  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<SubmissionPhase>("idle")
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)

  const removeTrustlineCallback = useCallback(
    async (options: RemoveTrustlineOptions): Promise<TransactionResult> => {
      setLoading(true)
      setError(null)
      setResult(null)

      try {
        const outcome = await removeTrustline(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase: setPhase },
          options
        )
        setResult(outcome)
        return outcome
      } catch (err) {
        setPhase("idle")

        if (err instanceof RemoveTrustlineAbortedError || isPreflightError(err)) {
          throw err
        }

        const stellarError = err as StellarError & {
          hash?: string
          isSubmissionFailure?: boolean
        }

        if (stellarError.code === "TX_TIMEOUT") {
          setResult({ hash: stellarError.hash ?? "", status: "pending" })
        } else if (stellarError.isSubmissionFailure) {
          setResult({ hash: stellarError.hash ?? "", status: "failed" })
        }

        setError(stellarError)
        throw stellarError
      } finally {
        setLoading(false)
      }
    },
    [network, networkConfig, wallet, queryStore, transactionTimeout]
  )

  const reset = useCallback(() => {
    setError(null)
    setResult(null)
    setPhase("idle")
  }, [])

  return { removeTrustline: removeTrustlineCallback, loading, phase, error, result, reset }
}
