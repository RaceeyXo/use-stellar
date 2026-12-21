import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useAnchor } from "./useAnchor"
import { authenticateSep10, decodeSep10Expiry } from "../actions/sep10Auth"
import { getWalletSessionStorage } from "../runtime/walletSession"
import { toStellarError, type StellarError } from "../errors"
import type { UseSep10AuthOptions, UseSep10AuthReturn } from "../types"

const STORAGE_KEY_PREFIX = "sep10_jwt_"
const MAX_TIMEOUT = 2_147_483_647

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
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const operation = useRef(0)

  useEffect(() => {
    const id = ++operation.current
    setToken(null)
    setError(null)
    if (!persist || !resolvedAccount) {
      setRestoring(false)
      return
    }
    const adapter = getWalletSessionStorage(storage)
    if (!adapter) return
    setRestoring(true)
    void (async () => {
      try {
        const saved = await adapter.getItem(storageKey)
        if (id !== operation.current) return
        const expiry = saved ? decodeSep10Expiry(saved) : null
        if (saved && expiry && expiry <= new Date()) {
          await adapter.removeItem(storageKey)
          return
        }
        setToken(saved)
      } finally {
        if (id === operation.current) setRestoring(false)
      }
    })()
  }, [persist, resolvedAccount, runtime.network, storage, storageKey])

  const expiresAt = useMemo(() => (token ? decodeSep10Expiry(token) : null), [token])

  useEffect(() => {
    if (!token || !expiresAt) return
    const adapter = persist ? getWalletSessionStorage(storage) : null
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    const schedule = () => {
      const remaining = expiresAt.getTime() - Date.now()
      if (remaining <= 0) {
        setToken(null)
        if (adapter) void adapter.removeItem(storageKey)
        return
      }
      timer = setTimeout(() => {
        if (!cancelled) schedule()
      }, Math.min(remaining, MAX_TIMEOUT))
    }
    schedule()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [token, expiresAt, persist, storage, storageKey])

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
        setToken(next)
        if (persist) await getWalletSessionStorage(storage)?.setItem(storageKey, next)
      }
      return next
    } catch (cause) {
      const next = toStellarError(cause)
      if (id === operation.current) setError(next)
      throw next
    } finally {
      if (id === operation.current) setLoading(false)
    }
  }, [runtime, anchor, anchorError, homeDomain, resolvedAccount, memo, clientDomain, signClientDomain, persist, storage, storageKey])

  const logout = useCallback(() => {
    operation.current += 1
    setToken(null)
    setError(null)
    if (persist) void getWalletSessionStorage(storage)?.removeItem(storageKey)
  }, [persist, storage, storageKey])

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
