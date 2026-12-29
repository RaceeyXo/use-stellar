import { useState } from "react"
import { mockHorizonServer, TESTNET_ADDRESS_A, TESTNET_ADDRESS_B } from "@stellar/stellar-sdk"
import { onlineManager, usePayments } from "../index"
import { act, renderHookWithStellar, setAppState, setOnline, waitFor } from "../test-utils"
import { assertNoDomGlobals } from "../test-utils/platform"

// Testnet addresses only (see core's SDK mock).
const ADDRESS = TESTNET_ADDRESS_A
const COUNTERPARTY = TESTNET_ADDRESS_B

function makePayment(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    paging_token: id,
    type: "payment",
    transaction_hash: `tx_${id}`,
    created_at: "2026-01-01T00:00:00Z",
    from: COUNTERPARTY,
    to: ADDRESS,
    amount: "1.0000000",
    asset_type: "native",
    ...overrides,
  }
}

/** A Horizon collection page whose next()/prev() are jest mocks. */
function pageOf(records: unknown[], links: { next?: jest.Mock; prev?: jest.Mock } = {}) {
  const empty = { records: [] as unknown[], next: jest.fn(), prev: jest.fn() }
  return {
    records,
    next: links.next ?? jest.fn().mockResolvedValue(empty),
    prev: links.prev ?? jest.fn().mockResolvedValue(empty),
  }
}

/** A promise the test resolves by hand, to hold a request in flight. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const ids = (payments: { id: string }[]) => payments.map(p => p.id)

describe("usePayments on React Native", () => {
  // A fresh query builder per test: Horizon.Server is mocked to return the
  // shared mockHorizonServer, so nothing here reaches the network.
  let call: jest.Mock

  beforeEach(() => {
    call = jest.fn()
    const builder = {
      forAccount: jest.fn(),
      limit: jest.fn(),
      order: jest.fn(),
      cursor: jest.fn(),
      call,
    }
    builder.forAccount.mockReturnValue(builder)
    builder.limit.mockReturnValue(builder)
    builder.order.mockReturnValue(builder)
    builder.cursor.mockReturnValue(builder)
    mockHorizonServer.payments.mockReset().mockReturnValue(builder)
  })

  // The core onlineManager is a process-wide singleton the harness reset does
  // not touch; leave it online so one test cannot starve the next.
  afterEach(() => {
    onlineManager.setOnline(true)
  })

  describe("initial load", () => {
    it("loads and normalizes the first page without DOM globals", async () => {
      assertNoDomGlobals()
      call.mockResolvedValue(pageOf([makePayment("1", { amount: "10.5000000" }), makePayment("2")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )

      await waitFor(() => expect(result.current.loading).toBe(false))

      expect(call).toHaveBeenCalledTimes(1)
      expect(result.current.error).toBeNull()
      expect(result.current.payments).toHaveLength(2)
      expect(result.current.payments[0]).toMatchObject({
        id: "1",
        txHash: "tx_1",
        type: "payment",
        from: COUNTERPARTY,
        to: ADDRESS,
        amount: "10.5000000",
        asset: "XLM",
        direction: "incoming",
      })
      await unmount()
    })

    it("over-fetches by one record to detect another page", async () => {
      call.mockResolvedValue(pageOf([makePayment("1"), makePayment("2"), makePayment("3")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, limit: 2 })
      )

      await waitFor(() => expect(result.current.loading).toBe(false))

      const builder = mockHorizonServer.payments()
      expect(builder.limit).toHaveBeenCalledWith(3)
      expect(ids(result.current.payments)).toEqual(["1", "2"])
      expect(result.current.hasNext).toBe(true)
      expect(result.current.hasPrev).toBe(false)
      await unmount()
    })

    it("does not fetch without an address", async () => {
      const { result, unmount } = await renderHookWithStellar(() => usePayments())

      await act(async () => {
        await Promise.resolve()
      })

      expect(call).not.toHaveBeenCalled()
      expect(result.current.payments).toEqual([])
      expect(result.current.loading).toBe(false)
      await unmount()
    })
  })

  describe("app foreground", () => {
    it("keeps its data across a background/foreground cycle", async () => {
      call.mockResolvedValue(pageOf([makePayment("1")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      await act(async () => setAppState("background"))
      await act(async () => setAppState("active"))
      await act(async () => {
        await Promise.resolve()
      })

      expect(ids(result.current.payments)).toEqual(["1"])
      expect(result.current.error).toBeNull()
      await unmount()
    })

    // usePayments does not subscribe to the focus manager, so foregrounding
    // does not refetch by itself. The caller refetches explicitly (for
    // example from its own AppState handler), and that must work on native.
    it("refetches on demand once the app is back in the foreground", async () => {
      call
        .mockResolvedValueOnce(pageOf([makePayment("1")]))
        .mockResolvedValueOnce(pageOf([makePayment("2"), makePayment("1")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(call).toHaveBeenCalledTimes(1)

      await act(async () => setAppState("background"))
      await act(async () => setAppState("active"))
      expect(call).toHaveBeenCalledTimes(1)

      await act(async () => result.current.refetch())
      await waitFor(() => expect(ids(result.current.payments)).toEqual(["2", "1"]))
      expect(call).toHaveBeenCalledTimes(2)
      await unmount()
    })
  })

  describe("offline", () => {
    it("does not request a new query while offline and fetches once on reconnect", async () => {
      call.mockResolvedValue(pageOf([makePayment("1")]))

      // A second, stable subscriber keeps the NetInfo listener attached while
      // the first one switches queries.
      let selectAddress: (address: string) => void = () => {}
      const { result, unmount } = await renderHookWithStellar(() => {
        const [current, setCurrent] = useState(ADDRESS)
        selectAddress = setCurrent
        usePayments({ address: ADDRESS })
        return usePayments({ address: current })
      })
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(call).toHaveBeenCalledTimes(1)

      // A query nobody has loaded yet, asked for while the device is offline.
      await act(async () => setOnline(false))
      call.mockResolvedValue(pageOf([makePayment("9", { to: COUNTERPARTY, from: ADDRESS })]))
      await act(async () => selectAddress(COUNTERPARTY))
      await act(async () => {
        await Promise.resolve()
      })

      expect(call).toHaveBeenCalledTimes(1)
      expect(result.current.payments).toEqual([])

      await act(async () => setOnline(true))
      await waitFor(() => expect(ids(result.current.payments)).toEqual(["9"]))
      expect(call).toHaveBeenCalledTimes(2)
      await unmount()
    })

    it("keeps showing loaded data while offline without raising an error", async () => {
      call.mockResolvedValue(pageOf([makePayment("1")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      await act(async () => setOnline(false))
      await act(async () => result.current.refetch())
      await act(async () => {
        await Promise.resolve()
      })

      expect(call).toHaveBeenCalledTimes(1)
      expect(ids(result.current.payments)).toEqual(["1"])
      expect(result.current.error).toBeNull()
      await unmount()
    })
  })

  describe("error codes", () => {
    it("maps a 404 to ACCOUNT_NOT_FOUND", async () => {
      call.mockRejectedValue({ response: { status: 404 } })

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )

      await waitFor(() => expect(result.current.error).not.toBeNull())
      expect(result.current.error?.code).toBe("ACCOUNT_NOT_FOUND")
      expect(result.current.payments).toEqual([])
      expect(result.current.loading).toBe(false)
      await unmount()
    })

    it("maps a plain network failure to NETWORK_ERROR", async () => {
      call.mockRejectedValue(new Error("Network Error"))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS })
      )

      await waitFor(() => expect(result.current.error).not.toBeNull())
      expect(result.current.error?.code).toBe("NETWORK_ERROR")
      await unmount()
    })

    it("maps a 429 to RATE_LIMITED once retries are exhausted", async () => {
      call.mockRejectedValue({ response: { status: 429 } })

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, maxRetries: 0 })
      )

      await waitFor(() => expect(result.current.error).not.toBeNull())
      expect(result.current.error?.code).toBe("RATE_LIMITED")
      await unmount()
    })

    it("surfaces a failed page navigation as an error", async () => {
      call
        .mockResolvedValueOnce(pageOf([makePayment("1"), makePayment("2"), makePayment("3")]))
        .mockRejectedValue({ response: { status: 404 } })

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, limit: 2 })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      await act(async () => {
        await result.current.fetchNext()
      })

      expect(result.current.error?.code).toBe("ACCOUNT_NOT_FOUND")
      expect(result.current.loading).toBe(false)
      await unmount()
    })
  })

  describe("pagination (FlatList onEndReached)", () => {
    it("moves to the next page", async () => {
      const page2 = pageOf([makePayment("4"), makePayment("5")])
      call
        .mockResolvedValueOnce(pageOf([makePayment("1"), makePayment("2"), makePayment("3")]))
        .mockResolvedValue(page2)

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, limit: 2 })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      await act(async () => {
        await result.current.fetchNext()
      })

      // The second page is re-queried after the last visible record ("2"), not via next().
      expect(call).toHaveBeenCalledTimes(2)
      expect(ids(result.current.payments)).toEqual(["4", "5"])
      expect(result.current.hasNext).toBe(false)
      expect(result.current.hasPrev).toBe(true)
      await unmount()
    })

    it("does nothing when there is no next page", async () => {
      call.mockResolvedValue(pageOf([makePayment("1")]))

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, limit: 2 })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      await act(async () => {
        await result.current.fetchNext()
      })

      expect(ids(result.current.payments)).toEqual(["1"])
      expect(result.current.hasNext).toBe(false)
      await unmount()
    })

    it("shows each record once when fetchNext is called twice in quick succession", async () => {
      const gate = deferred<ReturnType<typeof pageOf>>()
      call
        .mockResolvedValueOnce(pageOf([makePayment("1"), makePayment("2"), makePayment("3")]))
        .mockReturnValue(gate.promise)

      const { result, unmount } = await renderHookWithStellar(() =>
        usePayments({ address: ADDRESS, limit: 2 })
      )
      await waitFor(() => expect(result.current.loading).toBe(false))

      // onEndReached can fire twice before the first request settles.
      const fetchNext = result.current.fetchNext
      let both: Promise<unknown[]> = Promise.resolve([])
      await act(async () => {
        both = Promise.all([fetchNext(), fetchNext()])
      })
      await act(async () => {
        gate.resolve(pageOf([makePayment("4"), makePayment("5")]))
        await both
      })

      const shown = ids(result.current.payments)
      expect(new Set(shown).size).toBe(shown.length)
      expect(shown).toEqual(["4", "5"])
      await unmount()
    })

    // KNOWN BUG, deliberately not patched in this test-only change: fetchNext
    // reads `next` from the render closure and has no in-flight guard, so two
    // calls before the first settles each request the same page. The displayed
    // records stay correct (the test above), but Horizon is hit twice. This
    // `it.failing` goes red the day the hook is fixed — then change it to `it`.
    it.failing(
      "requests the next page only once when fetchNext is called twice in quick succession",
      async () => {
        const gate = deferred<ReturnType<typeof pageOf>>()
        call
          .mockResolvedValueOnce(pageOf([makePayment("1"), makePayment("2"), makePayment("3")]))
          .mockReturnValue(gate.promise)

        const { result, unmount } = await renderHookWithStellar(() =>
          usePayments({ address: ADDRESS, limit: 2 })
        )
        await waitFor(() => expect(result.current.loading).toBe(false))

        const fetchNext = result.current.fetchNext
        let both: Promise<unknown[]> = Promise.resolve([])
        await act(async () => {
          both = Promise.all([fetchNext(), fetchNext()])
        })
        await act(async () => {
          gate.resolve(pageOf([makePayment("4"), makePayment("5")]))
          await both
        })

        // Expects the fixed behaviour: initial load + one page request = 2 calls. Under the
        // known bug both fetchNext calls query Horizon (3 calls), so this throws and it.failing passes.
        expect(call).toHaveBeenCalledTimes(2)
        await unmount()
      }
    )
  })
})
