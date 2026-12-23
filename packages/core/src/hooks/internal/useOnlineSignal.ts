import { useEffect } from "react"
import { onlineManager } from "../../runtime/onlineManager"

const noop = () => undefined

/**
 * Keeps the platform's connectivity signal attached while a write hook is
 * mounted, so its offline check works with no query hook on screen.
 *
 * `onlineManager` only listens while something subscribes, and React Native
 * has no `navigator.onLine` to fall back on. NetInfo also reports its first
 * state asynchronously, so subscribing at submit time would be too late.
 */
export function useOnlineSignal(): void {
  useEffect(() => onlineManager.subscribe(noop), [])
}
