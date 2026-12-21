import { useCallback, useRef, useState } from "react"
import type { SubmissionPhase } from "../../types"

/**
 * Tracks the `SubmissionPhase` of a write hook's latest operation.
 *
 * `begin()` starts an operation and returns its `onPhase` callback (passed to
 * the action) and `end()` (called once it settles). Only the latest operation
 * moves `phase`: one superseded by a newer call or by `resetPhase()` is
 * ignored, so an abandoned submission cannot report "signing" after reset.
 */
export function useSubmissionPhase() {
  const [phase, setPhase] = useState<SubmissionPhase>("idle")
  const operation = useRef(0)

  const begin = useCallback(() => {
    const id = ++operation.current
    return {
      onPhase: (next: SubmissionPhase) => {
        if (id === operation.current) setPhase(next)
      },
      end: () => {
        if (id === operation.current) setPhase("idle")
      },
    }
  }, [])

  const resetPhase = useCallback(() => {
    operation.current += 1
    setPhase("idle")
  }, [])

  return { phase, begin, resetPhase }
}
