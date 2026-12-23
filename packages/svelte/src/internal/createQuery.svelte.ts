import { untrack } from "svelte"
import {
  createQueryObserver,
  focusManager,
  onlineManager,
  type QueryObserver,
  type QueryObserverSnapshot,
  type QueryStore,
} from "use-stellar/core"

interface LifecycleConfig {
  refetchOnFocus: boolean
  refetchOnReconnect: boolean
}
interface LifecycleState {
  observers: Set<QueryObserver<unknown>>
  cleanup: Array<() => void>
  config: LifecycleConfig
}
const lifecycles = new WeakMap<QueryStore, LifecycleState>()

/** Sets whether a store's active queries refetch on window focus and on reconnect. */
export function configureQueryLifecycle(store: QueryStore, config: Partial<LifecycleConfig>): void {
  const resolved = {
    refetchOnFocus: config.refetchOnFocus ?? true,
    refetchOnReconnect: config.refetchOnReconnect ?? true,
  }
  const current = lifecycles.get(store)
  if (current) current.config = resolved
  else lifecycles.set(store, { observers: new Set(), cleanup: [], config: resolved })
}

function registerActiveObserver(store: QueryStore, observer: QueryObserver<unknown>): () => void {
  let state = lifecycles.get(store)
  if (!state) {
    configureQueryLifecycle(store, {})
    state = lifecycles.get(store)!
  }
  const lifecycle = state
  lifecycle.observers.add(observer)
  // One focus and one online listener per store, however many queries are active.
  if (lifecycle.cleanup.length === 0) {
    lifecycle.cleanup.push(
      focusManager.subscribe(focused => {
        if (focused && lifecycle.config.refetchOnFocus)
          lifecycle.observers.forEach(item => void item.fetch())
      }),
      onlineManager.subscribe(online => {
        if (online && lifecycle.config.refetchOnReconnect)
          lifecycle.observers.forEach(item => void item.fetch())
      })
    )
  }
  return () => {
    lifecycle.observers.delete(observer)
    if (lifecycle.observers.size === 0) {
      lifecycle.cleanup.forEach(cleanup => cleanup())
      lifecycle.cleanup = []
    }
  }
}

export interface CreateQueryOptions<T> {
  store: QueryStore
  /** Read reactively: a change to the serialized key refetches. */
  queryKey: () => readonly unknown[]
  queryFn: () => Promise<T>
  /** Read reactively. A disabled query never fetches. Defaults to enabled. */
  enabled?: () => boolean
  staleTime?: () => number | undefined
  maxRetries?: () => number | undefined
}

export interface QueryState<T> {
  readonly data: T | null
  readonly loading: boolean
  readonly error: unknown
  readonly updatedAt: number | null
  /** When a rate limit (429) lifts, if the last request hit one. */
  readonly rateLimitedUntil: number | null
  /** Fetches now, even if the cached data is still fresh. */
  refetch: () => Promise<void>
}

const IDLE: QueryObserverSnapshot<never> = Object.freeze({
  data: null,
  loading: false,
  error: null,
  updatedAt: null,
})

/**
 * Projects core's framework-neutral query observer into rune state. Call it
 * during component initialisation.
 *
 * The observer is created in an `$effect`, so it starts once the component
 * mounts, never during server rendering, and is destroyed when the component
 * is. Components that ask for the same key share one request through the
 * store.
 */
export function createQuery<T>(options: CreateQueryOptions<T>): QueryState<T> {
  let snapshot = $state.raw<QueryObserverSnapshot<T>>(IDLE)
  let observer: QueryObserver<T> | null = null

  const resolve = () => ({
    store: options.store,
    queryKey: options.queryKey(),
    queryFn: options.queryFn,
    enabled: options.enabled?.() ?? true,
    staleTime: options.staleTime?.(),
    maxRetries: options.maxRetries?.(),
  })

  // Lifetime: one observer per mounted instance, torn down with it.
  $effect(() => {
    const created = createQueryObserver<T>(untrack(resolve))
    observer = created
    const unregister = registerActiveObserver(options.store, created as QueryObserver<unknown>)
    const unsubscribe = created.subscribe(next => {
      snapshot = { ...next }
    })
    snapshot = { ...created.getSnapshot() }
    return () => {
      unsubscribe()
      unregister()
      created.destroy()
      if (observer === created) observer = null
    }
  })

  // Inputs: Svelte batches effects, so inputs that change together (a
  // contract id and a method, say) produce one request for the final pair.
  // The observer ignores a call whose key and settings did not change.
  $effect(() => {
    const next = resolve()
    untrack(() => {
      if (!observer) return
      observer.setOptions(next)
      snapshot = { ...observer.getSnapshot() }
    })
  })

  return {
    get data() {
      return snapshot.data
    },
    get loading() {
      return snapshot.loading
    },
    get error() {
      return snapshot.error
    },
    get updatedAt() {
      return snapshot.updatedAt
    },
    get rateLimitedUntil() {
      void snapshot
      return observer?.getRateLimitedUntil() ?? null
    },
    refetch: () => observer?.fetch({ force: true }) ?? Promise.resolve(),
  }
}
