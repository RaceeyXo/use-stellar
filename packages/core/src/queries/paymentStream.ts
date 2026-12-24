import { createStellarError } from "../errors"
import { getHorizonServer } from "../utils"
import { computeBackoffDelay } from "../utils/retryWithBackoff"
import { normalizePayment, type PaymentRecord } from "./payments"
import type { NetworkConfig, NormalizedPayment, StellarError } from "../types"

export interface PaymentStreamSnapshot {
  payments: NormalizedPayment[]
  connected: boolean
  error: StellarError | null
  cursor: string | null
}

export interface PaymentStreamController {
  start: () => void
  close: () => void
  reconnect: () => void
  clear: () => void
  getSnapshot: () => PaymentStreamSnapshot
  subscribe: (listener: (snapshot: PaymentStreamSnapshot) => void) => () => void
}

interface StreamHandlers {
  onmessage: (record: unknown) => void
  onerror: (error: unknown) => void
}

/** The parts of an `EventSource` (the WHATWG one, or `react-native-sse`) used here. */
interface EventSourceLike {
  addEventListener(type: string, listener: (event: { data?: string | null }) => void): void
  close(): void
}
type EventSourceConstructor = new (url: string, init?: Record<string, unknown>) => EventSourceLike

/**
 * The global `EventSource` on React Native, where `@use-stellar/react-native/polyfills`
 * installs one from `react-native-sse`.
 *
 * `@stellar/stellar-sdk` 17 streams through the `eventsource` package, which
 * reads streamed `fetch` response bodies. React Native's `fetch` has none, so
 * the SDK's `stream()` cannot work there; on React Native the stream is opened
 * with the global `EventSource` instead, as SDK 15 did. Web and Node keep the
 * SDK's stream.
 */
function reactNativeEventSource(): EventSourceConstructor | undefined {
  const isReactNative = typeof navigator !== "undefined" && navigator.product === "ReactNative"
  if (!isReactNative) return undefined
  return (globalThis as { EventSource?: EventSourceConstructor }).EventSource
}

/** Opens Horizon's payments stream with a global `EventSource`. Returns its close function. */
function streamWithEventSource(
  EventSourceImpl: EventSourceConstructor,
  url: string,
  handlers: StreamHandlers
): () => void {
  const source = new EventSourceImpl(url, { headers: { Accept: "text/event-stream" } })
  source.addEventListener("message", event => {
    if (!event.data) return
    let record: unknown
    try {
      record = JSON.parse(event.data)
    } catch (error) {
      handlers.onerror(error)
      return
    }
    // Horizon's "hello" greeting arrives as an `open` event, but a bare string
    // is never a payment.
    if (record && typeof record === "object") handlers.onmessage(record)
  })
  source.addEventListener("error", event => handlers.onerror(event))
  // Horizon ends a stream with a `close` event carrying "byebye": reconnect from
  // the cursor. `react-native-sse` also fires `close`, without data, when it is
  // closed locally (on close(), or when the app goes to the background); that
  // is not a lost connection.
  source.addEventListener("close", event => {
    if (event.data) handlers.onerror(event)
  })
  return () => source.close()
}

/** `{horizonUrl}/accounts/{address}/payments?cursor=…`, the URL `stream()` opens. */
function paymentsStreamUrl(horizonUrl: string, address: string, cursor: string): string {
  const url = new URL(
    `accounts/${encodeURIComponent(address)}/payments`,
    horizonUrl.endsWith("/") ? horizonUrl : `${horizonUrl}/`
  )
  url.searchParams.set("cursor", cursor)
  return url.toString()
}

export function createPaymentStream(options: {
  networkConfig: NetworkConfig
  address: string
  cursor?: string
  bufferSize?: number
}): PaymentStreamController {
  const listeners = new Set<(snapshot: PaymentStreamSnapshot) => void>()
  let snapshot: PaymentStreamSnapshot = {
    payments: [],
    connected: false,
    error: null,
    cursor: null,
  }
  let cursor = options.cursor ?? "now"
  let closeSource: (() => void) | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let generation = 0
  let attempts = 0

  const emit = (next: Partial<PaymentStreamSnapshot>) => {
    snapshot = { ...snapshot, ...next }
    listeners.forEach(listener => listener(snapshot))
  }
  const close = () => {
    generation += 1
    if (reconnectTimer) clearTimeout(reconnectTimer)
    reconnectTimer = null
    closeSource?.()
    closeSource = null
    emit({ connected: false })
  }
  const start = () => {
    close()
    const activeGeneration = generation
    const handlers: StreamHandlers = {
      onmessage: record => {
        if (activeGeneration !== generation) return
        const token = (record as { paging_token?: string }).paging_token
        if (token) cursor = token
        attempts = 0
        emit({
          connected: true,
          error: null,
          cursor,
          payments: [
            normalizePayment(record as unknown as PaymentRecord, options.address),
            ...snapshot.payments,
          ].slice(0, options.bufferSize ?? 50),
        })
      },
      onerror: () => {
        if (activeGeneration !== generation) return
        closeSource?.()
        closeSource = null
        emit({
          connected: false,
          error: createStellarError(
            "NETWORK_ERROR",
            "Payment stream connection lost. Reconnecting..."
          ),
        })
        reconnectTimer = setTimeout(start, computeBackoffDelay(attempts++))
      },
    }
    const EventSourceImpl = reactNativeEventSource()
    closeSource = EventSourceImpl
      ? streamWithEventSource(
          EventSourceImpl,
          paymentsStreamUrl(options.networkConfig.horizonUrl, options.address, cursor),
          handlers
        )
      : getHorizonServer(options.networkConfig)
          .payments()
          .forAccount(options.address)
          .cursor(cursor)
          .stream(handlers)
    emit({ connected: true })
  }
  return {
    start,
    close,
    reconnect: () => {
      attempts = 0
      start()
    },
    clear: () => emit({ payments: [] }),
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      listener(snapshot)
      return () => listeners.delete(listener)
    },
  }
}
