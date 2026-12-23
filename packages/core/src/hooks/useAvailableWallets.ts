import { useCallback, useEffect, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { getWalletAdapters } from "../wallets/registry"
import type { WalletAdapter } from "../wallets/types"
import type {
  AvailableWallet,
  UseAvailableWalletsOptions,
  UseAvailableWalletsReturn,
  WalletAvailability,
} from "../types"
import type { PlatformKind } from "../runtime/platform"

const DEFAULT_TIMEOUT = 3_000

function supportsPlatform(adapter: WalletAdapter, kind: PlatformKind): boolean {
  if (kind === "server" || adapter.metadata.supported === false) return false
  const { platforms } = adapter.metadata
  return !platforms || platforms.includes(kind)
}

/** Resolves `false` when the adapter throws, rejects or does not answer in time. */
function checkAvailability(adapter: WalletAdapter, timeout: number): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), timeout)
    const settle = (available: boolean) => {
      clearTimeout(timer)
      resolve(available)
    }
    Promise.resolve()
      .then(() => adapter.isAvailable())
      .then(available => settle(available === true))
      .catch(() => settle(false))
  })
}

/**
 * Lists the registered wallets for the current platform and whether each one
 * can be connected right now. Use it to build a wallet picker.
 *
 * Every wallet is checked at the same time, each with its own time limit, so
 * one that throws or never answers is shown as unavailable without holding up
 * the rest. Browser extensions can load late, so the list is checked again
 * when the window gets focus, and whenever you call `refresh()`.
 *
 * Nothing is checked on the server: the list is empty there and on the first
 * client render, so server and client markup match.
 *
 * @example
 * const { wallets } = useAvailableWallets()
 * wallets.filter(w => w.status === "available")
 */
export function useAvailableWallets({
  timeout = DEFAULT_TIMEOUT,
}: UseAvailableWalletsOptions = {}): UseAvailableWalletsReturn {
  const { platform } = useStellarContext()
  const [wallets, setWallets] = useState<AvailableWallet[]>([])
  const [pending, setPending] = useState(0)
  // Each check run has an id; answers from an older run are dropped.
  const runRef = useRef(0)
  const kind = platform.kind

  const refresh = useCallback(() => {
    if (kind === "server" || platform.isServer) return
    const run = ++runRef.current
    const adapters = getWalletAdapters().filter(adapter => supportsPlatform(adapter, kind))

    // Keep the last known status while checking again, so a refresh on focus
    // does not make the list flicker.
    setWallets(previous =>
      adapters.map(adapter => ({
        type: adapter.metadata.type,
        name: adapter.metadata.name,
        status:
          previous.find(wallet => wallet.type === adapter.metadata.type)?.status ?? "checking",
      }))
    )
    setPending(adapters.length)

    for (const adapter of adapters) {
      void checkAvailability(adapter, timeout).then(available => {
        if (run !== runRef.current) return
        const status: WalletAvailability = available ? "available" : "unavailable"
        setWallets(previous =>
          previous.map(wallet =>
            wallet.type === adapter.metadata.type ? { ...wallet, status } : wallet
          )
        )
        setPending(count => Math.max(0, count - 1))
      })
    }
  }, [kind, platform.isServer, timeout])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    if (kind !== "web" || typeof window === "undefined") return
    const onFocus = () => refresh()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [kind, refresh])

  // Answers that arrive after unmount are ignored.
  useEffect(
    () => () => {
      runRef.current += 1
    },
    []
  )

  return { wallets, checking: pending > 0, refresh }
}
