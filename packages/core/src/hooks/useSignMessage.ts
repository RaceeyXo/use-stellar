import { useCallback, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { createStellarError, toStellarError } from "../errors"
import { getWalletAdapter } from "../wallets"
import type { SignedMessage, StellarError, UseSignMessageReturn } from "../types"

/**
 * Signs a plain message with the connected wallet, in the SEP-53 format.
 *
 * A signed message proves who controls an account without a transaction, a
 * fee or an anchor. Check it with {@link verifyMessage}, on your server or in
 * the app. The signature is always base64.
 *
 * Put a nonce you issued and your domain in the message, and check both when
 * you verify, so a signature cannot be replayed.
 *
 * `signMessage` resolves `null` on failure and sets `error`:
 * `WALLET_NOT_CONNECTED`, `WALLET_UNSUPPORTED` when the wallet cannot sign
 * messages, `SIGNING_FAILED` or `WALLET_REQUEST_REJECTED`.
 *
 * @example
 * const { signMessage } = useSignMessage()
 * const signed = await signMessage(`example.com wants you to sign in.\nNonce: ${nonce}`)
 */
export function useSignMessage(): UseSignMessageReturn {
  const { network, networkConfig, wallet } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<SignedMessage | null>(null)
  const operation = useRef(0)

  const signMessage = useCallback(
    async (message: string): Promise<SignedMessage | null> => {
      const id = ++operation.current
      setLoading(true)
      setError(null)
      setResult(null)
      try {
        if (!wallet.connected || !wallet.address || !wallet.wallet) {
          throw createStellarError(
            "WALLET_NOT_CONNECTED",
            "Wallet not connected. Call connect() first."
          )
        }
        const adapter = getWalletAdapter(wallet.wallet)
        if (!adapter.signMessage) {
          throw createStellarError(
            "WALLET_UNSUPPORTED",
            `${adapter.metadata.name} cannot sign messages.`
          )
        }
        const signature = await adapter.signMessage(message, {
          address: wallet.address,
          network,
          networkPassphrase: networkConfig.networkPassphrase,
        })
        const signed: SignedMessage = { message, address: wallet.address, signature }
        if (id === operation.current) setResult(signed)
        return signed
      } catch (err) {
        if (id === operation.current) setError(toStellarError(err))
        return null
      } finally {
        if (id === operation.current) setLoading(false)
      }
    },
    [network, networkConfig, wallet]
  )

  const reset = useCallback(() => {
    operation.current += 1
    setError(null)
    setResult(null)
    setLoading(false)
  }, [])

  return { signMessage, loading, error, result, reset }
}
