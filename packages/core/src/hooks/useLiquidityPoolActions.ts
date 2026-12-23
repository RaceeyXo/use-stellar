import { useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import {
  depositLiquidity,
  isLiquidityPoolSubmissionFailure,
  withdrawLiquidity,
  type LiquidityPoolDepositOptions,
  type LiquidityPoolWithdrawOptions,
} from "../actions/liquidityPool"
import type { StellarError, SubmissionPhase, TransactionResult } from "../types"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"

export type { LiquidityPoolDepositOptions, LiquidityPoolWithdrawOptions }

/**
 * Deposits into and withdraws from an AMM liquidity pool.
 *
 * Both actions build, sign, and submit a transaction through the connected
 * wallet, using the same fee strategy as every other writing hook: the bid
 * comes from the network's current base fee, not the SDK's `BASE_FEE` minimum.
 *
 * A deposit needs a trustline for the pool's shares. Without one, `error` is
 * `NO_TRUSTLINE`; create it with
 * `useAddTrustline().addTrustline({ pool: { assetA, assetB } })`, and get the
 * pool id from `getLiquidityPoolId`.
 *
 * A thin React adapter over the framework-neutral {@link depositLiquidity} and
 * {@link withdrawLiquidity} actions; it owns only the component state.
 */
export function useLiquidityPoolActions() {
  const context = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  async function run(
    action: (onPhase: (next: SubmissionPhase) => void) => Promise<TransactionResult>
  ): Promise<TransactionResult | null> {
    setLoading(true)
    setError(null)
    const { onPhase, end } = begin()
    try {
      const outcome = await action(onPhase)
      setResult(outcome)
      return outcome
    } catch (err) {
      const stellarError = toStellarError(err)
      if (isLiquidityPoolSubmissionFailure(err)) {
        setResult({ hash: (err as StellarError).hash ?? "", status: "failed" })
      } else if (stellarError?.code === "TX_TIMEOUT" && stellarError.hash) {
        // A 504: the outcome is unknown, so record the hash to poll with
        // useTransaction, as the other write hooks do.
        setResult({ hash: stellarError.hash, status: "pending" })
      }
      setError(stellarError)
      return null
    } finally {
      setLoading(false)
      end()
    }
  }

  const deposit = (options: LiquidityPoolDepositOptions) =>
    run(onPhase => depositLiquidity({ ...context, onPhase }, options))

  const withdraw = (options: LiquidityPoolWithdrawOptions) =>
    run(onPhase => withdrawLiquidity({ ...context, onPhase }, options))

  const reset = () => {
    setError(null)
    setResult(null)
    setLoading(false)
    resetPhase()
  }

  return { deposit, withdraw, loading, error, result, phase, reset }
}

/** What {@link useLiquidityPoolActions} returns. */
export type UseLiquidityPoolActionsReturn = ReturnType<typeof useLiquidityPoolActions>
