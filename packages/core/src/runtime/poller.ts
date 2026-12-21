import { focusManager as defaultFocusManager, type FocusManager } from "./focusManager"

/** Polling interval used when a caller passes no interval, or one that is not a positive number. */
export const DEFAULT_POLL_INTERVAL = 5_000

/** Returns `interval` when it is a finite positive number, otherwise `fallback`. */
export function normalizePollInterval(interval: unknown, fallback = DEFAULT_POLL_INTERVAL): number {
  return typeof interval === "number" && Number.isFinite(interval) && interval > 0
    ? interval
    : fallback
}

export interface FocusAwarePollerOptions {
  /** Milliseconds between polls. Invalid values fall back to {@link DEFAULT_POLL_INTERVAL}. */
  interval?: number
  /** Runs one poll. Errors are the caller's to handle; the poller never awaits it. */
  poll: () => void
  /**
   * Epoch milliseconds until which polling is paused, e.g. a `Retry-After`
   * window. Read on every tick, so it can change while the poller runs.
   */
  blockedUntil?: () => number | null | undefined
  /**
   * Returns `true` while a request is already in flight (including one that
   * is waiting out a retry back-off). A poll is skipped then rather than
   * starting a second request.
   */
  isBusy?: () => boolean
  /** Defaults to the shared focus manager. */
  focusManager?: Pick<FocusManager, "isFocused" | "subscribe">
}

/**
 * Polls on an interval while the app is focused.
 *
 * - No poll runs while the app is hidden; the timer is stopped, not skipped.
 * - Regaining focus polls once straight away, then restarts the interval.
 * - A poll is skipped while `blockedUntil()` is in the future, or while
 *   `isBusy()` reports a request still in flight.
 *
 * Returns a function that stops the timer and the focus subscription.
 */
export function startFocusAwarePoller(options: FocusAwarePollerOptions): () => void {
  const focus = options.focusManager ?? defaultFocusManager
  const delay = normalizePollInterval(options.interval)
  let timer: ReturnType<typeof setInterval> | null = null
  let stopped = false

  const isBlocked = () => {
    const until = options.blockedUntil?.()
    return typeof until === "number" && Date.now() < until
  }
  const tick = () => {
    if (!stopped && focus.isFocused() && !isBlocked() && !options.isBusy?.()) options.poll()
  }
  const clear = () => {
    if (timer !== null) clearInterval(timer)
    timer = null
  }
  const start = () => {
    clear()
    if (!stopped && focus.isFocused()) timer = setInterval(tick, delay)
  }

  start()
  const unsubscribe = focus.subscribe(focused => {
    if (stopped) return
    if (focused) {
      tick()
      start()
    } else {
      clear()
    }
  })

  return () => {
    stopped = true
    clear()
    unsubscribe()
  }
}
