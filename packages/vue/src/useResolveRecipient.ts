import {
  computed,
  ref,
  watch,
  toValue,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue"
import {
  detectRecipientKind,
  resolveRecipient,
  toStellarError,
  type ResolvedRecipient,
  type StellarError,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseResolveRecipientOptions {
  input?: MaybeRefOrGetter<string | undefined>
  debounceMs?: MaybeRefOrGetter<number | undefined>
}

export interface UseResolveRecipientReturn {
  recipient: Ref<ResolvedRecipient | null>
  kind: ComputedRef<ReturnType<typeof detectRecipientKind> | null>
  loading: Ref<boolean>
  error: Ref<StellarError | null>
}

/** Default wait, in milliseconds, after the last keystroke before resolving. */
export const DEFAULT_RECIPIENT_DEBOUNCE_MS = 300

/**
 * Resolves a "send to" field (G.../M.../federated name) into destination+memo.
 * A slow answer for old input never replaces a newer one.
 */
export function useResolveRecipient(
  options: UseResolveRecipientOptions = {}
): UseResolveRecipientReturn {
  const runtime = useStellarRuntime()
  const recipient = ref<ResolvedRecipient | null>(null)
  const loading = ref(false)
  const error = ref<StellarError | null>(null)
  let latest = 0

  const value = computed(() => {
    const raw = toValue(options.input)
    return typeof raw === "string" ? raw.trim() : ""
  })
  const debounceMs = computed(() => toValue(options.debounceMs) ?? DEFAULT_RECIPIENT_DEBOUNCE_MS)
  const kind = computed(() => (value.value ? detectRecipientKind(value.value) : null))

  watch(
    [value, debounceMs, () => runtime.network, () => runtime.networkConfig],
    ([inputValue, delay], _previous, onCleanup) => {
      const request = ++latest
      recipient.value = null
      error.value = null
      if (!inputValue) {
        loading.value = false
        return
      }
      loading.value = true
      const controller = new AbortController()
      const timer = setTimeout(() => {
        resolveRecipient(
          runtime.networkConfig,
          { input: inputValue },
          { signal: controller.signal }
        ).then(
          resolved => {
            if (request !== latest) return
            recipient.value = resolved
            loading.value = false
          },
          (caught: unknown) => {
            if (request !== latest) return
            error.value = toStellarError(caught)
            loading.value = false
          }
        )
      }, delay)

      // A newer input, or unmounting, cancels this one: its timer never fires
      // and a request already sent is aborted.
      onCleanup(() => {
        clearTimeout(timer)
        controller.abort()
      })
    },
    { immediate: true }
  )

  return { recipient, kind, loading, error }
}
