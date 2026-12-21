import {
  computed,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from "vue"
import {
  authenticateSep10,
  decodeSep10Expiry,
  offlineError,
  onlineManager,
  toStellarError,
  type StellarError,
  type SessionStorageAdapter,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseSep10AuthOptions {
  homeDomain: MaybeRefOrGetter<string>
  account?: MaybeRefOrGetter<string | null | undefined>
  memo?: MaybeRefOrGetter<string | undefined>
  clientDomain?: MaybeRefOrGetter<string | undefined>
  /** Required with `clientDomain`. See `signClientDomain` in the core options. */
  signClientDomain?: (xdr: string, networkPassphrase: string) => Promise<string>
  persist?: MaybeRefOrGetter<boolean>
  storage?: MaybeRefOrGetter<"local" | "session" | SessionStorageAdapter>
}
export interface UseSep10AuthReturn {
  token: ComputedRef<string | null>
  expiresAt: ComputedRef<Date | null>
  authenticated: ComputedRef<boolean>
  loading: ComputedRef<boolean>
  error: ComputedRef<StellarError | null>
  authenticate: () => Promise<string>
  logout: () => void
  reset: () => void
}

export function useSep10Auth(options: UseSep10AuthOptions): UseSep10AuthReturn {
  const runtime = useStellarRuntime()
  const token = shallowRef<string | null>(null),
    error = shallowRef<StellarError | null>(null)
  const loading = ref(false), restoring = ref(false)
  let operation = 0,
    disposed = false
  const resolvedAccount = computed(() => toValue(options.account) ?? runtime.wallet.address)
  const storageKey = computed(
    () => `sep10_jwt_${toValue(options.homeDomain)}_${resolvedAccount.value}_${runtime.network}`
  )
  const resolveStorage = (): SessionStorageAdapter | null => {
    const choice = toValue(options.storage) ?? "local"
    if (typeof choice === "object") return choice
    if (typeof window === "undefined") return null
    return choice === "session" ? window.sessionStorage : window.localStorage
  }

  watch(
    () => [storageKey.value, Boolean(toValue(options.persist)), toValue(options.storage)] as const,
    async ([key, persist]) => {
      const id = ++operation
      token.value = null
      if (!persist || !resolvedAccount.value) return
      const storage = resolveStorage()
      if (!storage) return
      restoring.value = true
      try {
        const saved = await storage.getItem(key)
        if (disposed || id !== operation) return
        const expiry = saved ? decodeSep10Expiry(saved) : null
        if (saved && expiry && expiry <= new Date()) await storage.removeItem(key)
        else token.value = saved
      } finally {
        if (!disposed && id === operation) restoring.value = false
      }
    },
    { immediate: true }
  )

  async function authenticate() {
    if (!onlineManager.isOnline()) throw offlineError()
    const id = ++operation
    loading.value = true
    error.value = null
    try {
      const result = await authenticateSep10(runtime, {
        homeDomain: toValue(options.homeDomain),
        account: toValue(options.account) ?? undefined,
        memo: toValue(options.memo),
        clientDomain: toValue(options.clientDomain),
        signClientDomain: options.signClientDomain,
      })
      if (!disposed && id === operation) {
        token.value = result
        if (toValue(options.persist)) await resolveStorage()?.setItem(storageKey.value, result)
      }
      return result
    } catch (cause) {
      if (!disposed && id === operation) error.value = toStellarError(cause)
      throw cause
    } finally {
      if (!disposed && id === operation) loading.value = false
    }
  }
  const logout = () => {
    operation += 1
    token.value = null
    error.value = null
    loading.value = false
    if (toValue(options.persist)) void resolveStorage()?.removeItem(storageKey.value)
  }
  onScopeDispose(() => {
    disposed = true
    operation += 1
  })
  const expiresAt = computed(() => (token.value ? decodeSep10Expiry(token.value) : null))
  watch(
    expiresAt,
    (expiry, _previous, onCleanup) => {
      if (!expiry) return
      let timer: ReturnType<typeof setTimeout>
      let cancelled = false
      const schedule = () => {
        const remaining = expiry.getTime() - Date.now()
        if (remaining <= 0) {
          token.value = null
          if (toValue(options.persist)) void resolveStorage()?.removeItem(storageKey.value)
        } else {
          timer = setTimeout(() => !cancelled && schedule(), Math.min(remaining, 2_147_483_647))
        }
      }
      schedule()
      onCleanup(() => {
        cancelled = true
        clearTimeout(timer)
      })
    },
    { immediate: true }
  )
  return {
    token: computed(() => token.value),
    expiresAt,
    authenticated: computed(() =>
      Boolean(token.value && (!expiresAt.value || expiresAt.value > new Date()))
    ),
    loading: computed(() => loading.value || restoring.value),
    error: computed(() => error.value),
    authenticate,
    logout,
    reset: logout,
  }
}
