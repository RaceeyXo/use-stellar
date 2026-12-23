import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"
import { QueryStore } from "use-stellar/core"
import { createQuery, type QueryState } from "../../src/internal/createQuery.svelte.js"
import { settle, withContext } from "../helpers.js"

afterEach(() => {
  document.body.innerHTML = ""
})

describe("createQuery", () => {
  it("shares one request between two components asking for the same key", async () => {
    const store = new QueryStore()
    const queryFn = vi.fn(async () => "balance")
    const first = withContext(() => createQuery({ store, queryKey: () => ["k", 1], queryFn }))
    const second = withContext(() => createQuery({ store, queryKey: () => ["k", 1], queryFn }))
    await settle()

    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(first.value.data).toBe("balance")
    expect(second.value.data).toBe("balance")
    first.destroy()
    second.destroy()
  })

  it("refetches when the key changes, once for inputs that change together", async () => {
    const store = new QueryStore()
    const input = $state({ id: 1, page: 1 })
    const queryFn = vi.fn(async () => `${input.id}:${input.page}`)
    const { value: query, destroy } = withContext(() =>
      createQuery({ store, queryKey: () => ["k", input.id, input.page], queryFn })
    )
    await settle()
    expect(query.data).toBe("1:1")

    input.id = 2
    input.page = 3
    flushSync()
    await settle()
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(query.data).toBe("2:3")
    destroy()
  })

  it("does nothing while disabled, and fetches once enabled", async () => {
    const store = new QueryStore()
    const gate = $state({ enabled: false })
    const queryFn = vi.fn(async () => "ready")
    const { value: query, destroy } = withContext(() =>
      createQuery({ store, queryKey: () => ["gated"], queryFn, enabled: () => gate.enabled })
    )
    await settle()
    expect(queryFn).not.toHaveBeenCalled()
    expect(query.loading).toBe(false)
    expect(query.data).toBeNull()

    gate.enabled = true
    flushSync()
    await settle()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query.data).toBe("ready")
    destroy()
  })

  it("unsubscribes on teardown, leaving no observer on the store", async () => {
    const store = new QueryStore()
    const subscribe = vi.spyOn(store, "subscribe")
    const queryFn = vi.fn(async () => 1)
    const { destroy } = withContext(() => createQuery({ store, queryKey: () => ["leak"], queryFn }))
    await settle()
    expect(subscribe).toHaveBeenCalledTimes(1)

    destroy()
    // With an observer left behind, an invalidation would refetch.
    store.invalidate(["leak"])
    await settle()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it("does not fetch until mounted, and refetch forces a request", async () => {
    const store = new QueryStore({ staleTime: 60_000 })
    const queryFn = vi.fn(async () => Date.now())
    let query!: QueryState<number>
    const { destroy } = withContext(() => {
      query = createQuery({ store, queryKey: () => ["fresh"], queryFn })
      // Still initialising: effects have not run, so nothing was requested.
      expect(queryFn).not.toHaveBeenCalled()
      return query
    })
    await settle()
    expect(queryFn).toHaveBeenCalledTimes(1)

    await query.refetch()
    expect(queryFn).toHaveBeenCalledTimes(2)
    destroy()
  })

  it("exposes a failed request on error", async () => {
    const store = new QueryStore()
    const failure = new Error("boom")
    const { value: query, destroy } = withContext(() =>
      createQuery({
        store,
        queryKey: () => ["fails"],
        queryFn: async () => {
          throw failure
        },
        maxRetries: () => 0,
      })
    )
    await settle()
    expect(query.error).toBe(failure)
    expect(query.loading).toBe(false)
    destroy()
  })
})
