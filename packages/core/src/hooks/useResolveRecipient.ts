import { useEffect, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError, type StellarError } from "../errors"
import { detectRecipientKind, resolveRecipient } from "../queries/recipient"
import type {
  ResolvedRecipient,
  UseResolveRecipientOptions,
  UseResolveRecipientReturn,
} from "../types"

/** Default wait, in milliseconds, after the last keystroke before resolving. */
export const DEFAULT_RECIPIENT_DEBOUNCE_MS = 300

/**
 * Resolves whatever the user put in a "send to" field — a G... address, an
 * M... muxed address, or a `name*domain` federated name — into the
 * destination and memo to pass to `useSendPayment`, and says whether the
 * account exists. A C... contract address is reported as an error, because a
 * classic payment cannot reach a contract.
 *
 * Resolution waits `debounceMs` after the last change, and an answer for older
 * input never replaces the answer for newer input.
 *
 * @example
 * const { recipient } = useResolveRecipient({ input: to })
 * await send({ to: recipient.destination, memo: recipient.memo, asset: "XLM", amount: "1" })
 */
export function useResolveRecipient({
  input,
  debounceMs = DEFAULT_RECIPIENT_DEBOUNCE_MS,
}: UseResolveRecipientOptions = {}): UseResolveRecipientReturn {
  const { network, networkConfig } = useStellarContext()
  const [recipient, setRecipient] = useState<ResolvedRecipient | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const latest = useRef(0)

  const value = typeof input === "string" ? input.trim() : ""
  const kind = value ? detectRecipientKind(value) : null

  useEffect(() => {
    const request = ++latest.current
    setRecipient(null)
    setError(null)
    if (!value) {
      setLoading(false)
      return
    }
    setLoading(true)
    const controller = new AbortController()

    const timer = setTimeout(() => {
      resolveRecipient(networkConfig, { input: value }, { signal: controller.signal }).then(
        resolved => {
          if (request !== latest.current) return
          setRecipient(resolved)
          setLoading(false)
        },
        (caught: unknown) => {
          if (request !== latest.current) return
          setError(toStellarError(caught))
          setLoading(false)
        }
      )
    }, debounceMs)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value, debounceMs, network, networkConfig])

  return { recipient, kind, loading, error }
}
