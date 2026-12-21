import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useAnchor } from "./useAnchor"
import { authenticateSep10, decodeSep10Expiry } from "../actions/sep10Auth"
import { getWalletSessionStorage } from "../runtime/walletSession"
import { toStellarError, type StellarError } from "../errors"
import type { UseSep10AuthOptions, UseSep10AuthReturn } from "../types"

const STORAGE_KEY_PREFIX = "sep10_jwt_"
/** `setTimeout` fires at once for delays above 2^31 - 1 ms (about 24.8 days). */
const MAX_TIMEOUT = 2_147_483_647

const isExpired = (token: string): boolean => {
  const expiry = decodeSep10Expiry(token)
  return Boolean(expiry && expiry <= new Date())
}

/**
 * SEP-10 web authentication against an anchor.
 *
 * With `persist: true` the token is saved under a key made of the home
 * domain, account and network, in `storage`: `"local"` (the default),
 * `"session"`, or any `SessionStorageAdapter`, including asynchronous ones
 * such as React Native's AsyncStorage. While an asynchronous adapter is read,
 * `loading` is `true`.
 *
 * Reloading the page and reconnecting the same account restores the token.
 * Switching accounts loads the token saved for the new account, if any, and
 * keeps the previous account's token under its own key. Expired tokens are
 * removed when read, and `authenticated` turns `false` at the expiry time on
 * its own. `logout()` removes the current account's token.
 */
export function useSep10Auth({
  homeDomain,
  account,
  memo,
  clientDomain,
  signClientDomain,
  persist = false,
  storage = "local",
}: UseSep10AuthOptions): UseSep10AuthReturn {
  const runtime = useStellarContext()
  const { anchor, loading: anchorLoading, error: anchorError } = useAnchor({ homeDomain })
  const resolvedAccount = account || runtime.wallet.address
  const storageKey = `${STORAGE_KEY_PREFIX}${homeDomain}_${resolvedAccount}_${runtime.network}`

  // A custom adapter is often an inline object, new on every render. Read it
  // through a ref and depend on its kind, so it does not re-run the restore.
  const storageRef = useRef(storage)
  storageRef.current = storage
  const storageKind = typeof storage === "string" ? storage : "custom"

  /** The persistence backend, or null when nothing is persisted. */
  const backend = useCallback(
    () => (persist && resolvedAccount ? getWalletSessionStorage(storageRef.current) : null),
    // storageKind stands in for the adapter object; see storageRef above.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- storageKind replaces storage
    [persist, resolvedAccount, storageKind]
  )

  /**
   * Reads the saved token. A synchronous backend (localStorage) answers in
   * the same render, so a reload shows no signed-out flash; an asynchronous
   * one returns a promise.
   */
  const readSaved = useCallback(
    (key: string): string | null | Promise<string | null> => {
      const store = backend()
      if (!store) return null
      const settle = (saved: string | null) => {
        if (saved && isExpired(saved)) {
          // An expired token is useless; drop it instead of leaving it behind.
          void Promise.resolve(store.removeItem(key)).catch(() => undefined)
          return null
        }
        return saved
      }
      try {
        const saved = store.getItem(key)
        return saved instanceof Promise ? saved.then(settle, () => null) : settle(saved)
      } catch {
        return null
      }
    },
    [backend]
  )

  // The token is stored with the key it belongs to. After an account or
  // network switch the key changes on that same render, so the previous
  // account's token is never returned for the new one, not even for the one
  // render before the effect below runs.
  const [session, setSession] = useState<{ key: string; token: string | null }>(() => {
    const saved = readSaved(storageKey)
    return { key: storageKey, token: typeof saved === "string" ? saved : null }
  })
  const [loading, setLoading] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const operation = useRef(0)
  // Separate from `operation`: an authenticate() started while a restore is
  // in flight must not leave `restoring` stuck at true.
  const restore = useRef(0)

  // When the key changes (wallet reconnects after a reload, account or network
  // switch), load the token saved under the new key. Other accounts' tokens
  // stay under their own keys; only an expired token is removed.
  useEffect(() => {
    const id = ++restore.current
    setError(null)
    operation.current += 1
    const saved = readSaved(storageKey)
    if (!(saved instanceof Promise)) {
      setSession({ key: storageKey, token: saved })
      setRestoring(false)
      return
    }
    setSession({ key: storageKey, token: null })
    setRestoring(true)
    void saved.then(token => {
      if (id !== restore.current) return
      setSession(current =>
        // An authenticate() that finished meanwhile wins over the saved token.
        current.key === storageKey && current.token === null ? { key: storageKey, token } : current
      )
      setRestoring(false)
    })
  }, [readSaved, storageKey])

  const token = session.key === storageKey ? session.token : null
  const expiresAt = useMemo(() => (token ? decodeSep10Expiry(token) : null), [token])

  // Expire on time, without waiting for some other re-render.
  useEffect(() => {
    if (!token || !expiresAt) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      const remaining = expiresAt.getTime() - Date.now()
      if (remaining > 0) {
        // Long expiries are reached in steps no longer than the timer limit.
        timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT))
        return
      }
      setSession(current =>
        current.key === storageKey && current.token === token
          ? { key: storageKey, token: null }
          : current
      )
      const store = backend()
      if (store) void Promise.resolve(store.removeItem(storageKey)).catch(() => undefined)
    }
    schedule()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [token, expiresAt, backend, storageKey])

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
        const store = backend()
        // A storage failure loses persistence, not the sign-in.
        if (store) await Promise.resolve(store.setItem(storageKey, next)).catch(() => undefined)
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
    backend,
    storageKey,
  ])

  const logout = useCallback(() => {
    operation.current += 1
    setSession({ key: storageKey, token: null })
    setError(null)
    const store = backend()
    if (store) void Promise.resolve(store.removeItem(storageKey)).catch(() => undefined)
  }, [backend, storageKey])

  const authenticated = Boolean(token && (!expiresAt || expiresAt > new Date()))
  return {
    token: authenticated ? token : null,
    expiresAt,
    authenticated,
    loading: loading || restoring || anchorLoading,
    error,
    authenticate,
    logout,
  }
}
