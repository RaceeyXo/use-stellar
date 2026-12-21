import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useAnchor } from "./useAnchor"
import { authenticateSep10, decodeSep10Expiry } from "../actions/sep10Auth"
import { isBrowser } from "../utils"
import { toStellarError, type StellarError } from "../errors"
import type { UseSep10AuthOptions, UseSep10AuthReturn } from "../types"

const STORAGE_KEY_PREFIX = "sep10_jwt_"

/**
 * SEP-10 web authentication against an anchor.
 *
 * With `persist: true` the token is saved in `localStorage` under a key made
 * of the home domain, account and network. Reloading the page and reconnecting
 * the same account restores it. Switching accounts loads the token saved for
 * the new account, if any, and keeps the previous account's token under its
 * own key. Expired tokens are removed when read; `logout()` removes the
 * current account's token.
 */
export function useSep10Auth({
  homeDomain,
  account,
  memo,
  clientDomain,
  signClientDomain,
  persist = false,
}: UseSep10AuthOptions): UseSep10AuthReturn {
  const runtime = useStellarContext()
  const { anchor, loading: anchorLoading, error: anchorError } = useAnchor({ homeDomain })
  const resolvedAccount = account || runtime.wallet.address
  const storageKey = `${STORAGE_KEY_PREFIX}${homeDomain}_${resolvedAccount}_${runtime.network}`
  const readSaved = useCallback(
    (key: string): string | null => {
      if (!persist || !isBrowser() || !resolvedAccount) return null
      const saved = localStorage.getItem(key)
      const expiry = saved ? decodeSep10Expiry(saved) : null
      if (saved && expiry && expiry <= new Date()) {
        // An expired token is useless; drop it instead of leaving it behind.
        localStorage.removeItem(key)
        return null
      }
      return saved
    },
    [persist, resolvedAccount]
  )
  // The token is stored with the key it belongs to. After an account or
  // network switch the key changes on that same render, so the previous
  // account's token is never returned for the new one, not even for the one
  // render before the effect below runs.
  const [session, setSession] = useState<{ key: string; token: string | null }>(() => ({
    key: storageKey,
    token: readSaved(storageKey),
  }))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const operation = useRef(0)

  // When the key changes (wallet reconnects after a reload, account or network
  // switch), load the token saved under the new key. Other accounts' tokens
  // stay under their own keys; only an expired token is removed.
  useEffect(() => {
    setError(null)
    operation.current += 1
    setSession({ key: storageKey, token: readSaved(storageKey) })
  }, [readSaved, storageKey])

  const authenticate = useCallback(async () => {
    const id = ++operation.current
    setLoading(true)
    setError(null)
    try {
      if (anchorError) throw anchorError
      if (!anchor) throw new Error("Anchor configuration not loaded yet")
      const next = await authenticateSep10(runtime, {
        homeDomain,
        account: resolvedAccount ?? undefined,
        memo,
        clientDomain,
        signClientDomain,
        anchor,
      })
      if (id === operation.current) {
        setSession({ key: storageKey, token: next })
        if (persist && isBrowser()) localStorage.setItem(storageKey, next)
      }
      return next
    } catch (cause) {
      const next = toStellarError(cause)
      if (id === operation.current) setError(next)
      throw next
    } finally {
      if (id === operation.current) setLoading(false)
    }
  }, [
    runtime,
    anchor,
    anchorError,
    homeDomain,
    resolvedAccount,
    memo,
    clientDomain,
    signClientDomain,
    persist,
    storageKey,
  ])

  const logout = useCallback(() => {
    operation.current += 1
    setSession({ key: storageKey, token: null })
    setError(null)
    if (persist && isBrowser()) localStorage.removeItem(storageKey)
  }, [persist, storageKey])
  const token = session.key === storageKey ? session.token : null
  const expiresAt = useMemo(() => (token ? decodeSep10Expiry(token) : null), [token])
  const authenticated = Boolean(token && (!expiresAt || expiresAt > new Date()))
  return {
    token: authenticated ? token : null,
    expiresAt,
    authenticated,
    loading: loading || anchorLoading,
    error,
    authenticate,
    logout,
  }
}
