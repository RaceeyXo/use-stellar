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
  getWalletSessionStorage,
  offlineError,
  onlineManager,
  toStellarError,
  type SessionStorageAdapter,
  type StellarError,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseSep10AuthOptions {
  homeDomain: MaybeRefOrGetter<string>
  account?: MaybeRefOrGetter<string | null | undefined>
  memo?: MaybeRefOrGetter<string | undefined>
  clientDomain?: MaybeRefOrGetter<string | undefined>
  /** Required with `clientDomain`. See `signClientDomain` in the core options. */
  signClientDomain?: (xdr: string, networkPassphrase: string) => Promise<string>
  /** Save the token so it survives a reload. Same caveats as the React hook. */
  persist?: MaybeRefOrGetter<boolean>
  /** Where to save it: `"local"` (default), `"session"`, or a custom adapter. */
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

/** `setTimeout` fires at once for delays above 2^31 - 1 ms (about 24.8 days). */
const MAX_TIMEOUT = 2_147_483_647

export function useSep10Auth(options: UseSep10AuthOptions): UseSep10AuthReturn {
  const runtime = useStellarRuntime()
  const account = () => toValue(options.account) || runtime.wallet.address
  // The storage key doubles as the identity the token was issued for. A switch
  // of account, network or anchor changes it, which hides the token at once,
  // so one account's token is never reported for another.
  const storageKey = computed(
    () => `sep10_jwt_${toValue(options.homeDomain)}_${account()}_${runtime.network}`
  )
  const session = shallowRef<{ key: string; token: string } | null>(null),
    error = shallowRef<StellarError | null>(null)
  const token = computed(() =>
    session.value && session.value.key === storageKey.value ? session.value.token : null
  )
  const loading = ref(false),
    restoring = ref(false)
  let operation = 0,
    restore = 0,
    disposed = false

  const backend = (): SessionStorageAdapter | null =>
    toValue(options.persist) && account()
      ? getWalletSessionStorage(toValue(options.storage) ?? "local")
      : null
  const remove = (key: string) => {
    const store = backend()
    if (store) void Promise.resolve(store.removeItem(key)).catch(() => undefined)
  }

  // Load the token saved under the current key. Other accounts' tokens stay
  // under their own keys; only an expired token is removed.
  watch(
    () => [storageKey.value, Boolean(toValue(options.persist)), toValue(options.storage)] as const,
    async ([key]) => {
      const id = ++restore
      const store = backend()
      if (!store) {
        restoring.value = false
        return
      }
      restoring.value = true
      try {
        const saved = await store.getItem(key)
        if (disposed || id !== restore) return
        const expiry = saved ? decodeSep10Expiry(saved) : null
        if (saved && expiry && expiry <= new Date()) remove(key)
        // An authenticate() that finished meanwhile wins over the saved token.
        else if (saved && token.value === null) session.value = { key, token: saved }
      } catch {
        // Unreadable storage means no saved session, not an error.
      } finally {
        if (!disposed && id === restore) restoring.value = false
      }
    },
    { immediate: true }
  )

  async function authenticate() {
    if (!onlineManager.isOnline()) throw offlineError()
    const id = ++operation
    const key = storageKey.value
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
        session.value = { key, token: result }
        const store = backend()
        // A storage failure loses persistence, not the sign-in.
        if (store) await Promise.resolve(store.setItem(key, result)).catch(() => undefined)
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
    session.value = null
    error.value = null
    loading.value = false
    remove(storageKey.value)
  }

  const expiresAt = computed(() => (token.value ? decodeSep10Expiry(token.value) : null))

  // Expire on time, without waiting for something else to change.
  watch(
    expiresAt,
    (expiry, _previous, onCleanup) => {
      if (!expiry) return
      const expiring = session.value
      let timer: ReturnType<typeof setTimeout> | undefined
      const schedule = () => {
        const remaining = expiry.getTime() - Date.now()
        if (remaining > 0) {
          // Long expiries are reached in steps no longer than the timer limit.
          timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT))
          return
        }
        if (session.value === expiring) session.value = null
        if (expiring) remove(expiring.key)
      }
      schedule()
      onCleanup(() => {
        if (timer) clearTimeout(timer)
      })
    },
    { immediate: true }
  )

  onScopeDispose(() => {
    disposed = true
    operation += 1
    restore += 1
  })

  return {
    token,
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
