import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from "vue"
import {
  signMessage as signMessageAction,
  toStellarError,
  type SignedMessage,
  type StellarError,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseSignMessageReturn {
  signMessage: (message: string) => Promise<SignedMessage | null>
  loading: Ref<boolean>
  error: ShallowRef<StellarError | null>
  result: ShallowRef<SignedMessage | null>
  reset: () => void
}

/**
 * Signs a plain message with the connected wallet (SEP-53).
 * Vue equivalent of the React `useSignMessage` hook.
 */
export function useSignMessage(): UseSignMessageReturn {
  const runtime = useStellarRuntime()
  const loading = ref(false)
  const error = shallowRef<StellarError | null>(null)
  const result = shallowRef<SignedMessage | null>(null)
  let operation = 0
  // A result that arrives after the component unmounts is dropped.
  onScopeDispose(() => {
    operation += 1
  })

  async function signMessage(message: string): Promise<SignedMessage | null> {
    const id = ++operation
    loading.value = true
    error.value = null
    result.value = null
    try {
      const signed = await signMessageAction({
        message,
        wallet: runtime.wallet,
        network: runtime.network,
        networkConfig: runtime.networkConfig,
      })
      if (id === operation) result.value = signed
      return signed
    } catch (err) {
      if (id === operation) error.value = toStellarError(err)
      return null
    } finally {
      if (id === operation) loading.value = false
    }
  }

  function reset(): void {
    operation += 1
    error.value = null
    result.value = null
    loading.value = false
  }

  return { signMessage, loading, error, result, reset }
}
