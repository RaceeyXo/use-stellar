import React from "react"
import { renderHook, act, waitFor } from "@testing-library/react"
import { StellarProvider } from "../context/StellarProvider"
import { useOperations } from "./useOperations"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

import { getHorizonServer } from "../utils"

const mockGetHorizonServer = getHorizonServer as jest.Mock

// Testnet addresses only.
const ADDRESS = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"
const OTHER = "GCO65JSAJYT47G3CA7BY24IWQGAAQM35KX4ZZUVN3UETSDFEKXEXKV6M"
const TX_HASH = "c".repeat(64)

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <StellarProvider network="testnet">{children}</StellarProvider>
)

function record(id: string, type = "account_merge") {
  return {
    id,
    paging_token: id,
    type,
    source_account: ADDRESS,
    created_at: "2024-01-01T00:00:00Z",
    transaction_hash: TX_HASH,
    transaction_successful: true,
    into: OTHER,
  }
}

// A fake operations collection "1".."total" that answers like Horizon.
function fakeServer(total: number, calls: string[] = []) {
  const all = Array.from({ length: total }, (_, i) => record(String(i + 1)))
  const request = async (order: "asc" | "desc", limit: number, cursor?: string) => {
    const sorted = order === "asc" ? all : [...all].reverse()
    const start = cursor ? sorted.findIndex(r => r.paging_token === cursor) + 1 : 0
    const records = sorted.slice(start, start + limit)
    const last = records[records.length - 1]?.paging_token ?? cursor
    const first = records[0]?.paging_token ?? cursor
    return {
      records,
      next: () => request(order, limit, last),
      prev: () => request(order === "asc" ? "desc" : "asc", limit, first),
    }
  }
  return {
    operations: () => {
      const state: { order: "asc" | "desc"; limit: number; cursor?: string } = {
        order: "asc",
        limit: 10,
      }
      const q = {
        forAccount: (id: string) => {
          calls.push(`account:${id}`)
          return q
        },
        forTransaction: (hash: string) => {
          calls.push(`transaction:${hash}`)
          return q
        },
        limit: (n: number) => {
          state.limit = n
          return q
        },
        order: (o: "asc" | "desc") => {
          state.order = o
          return q
        },
        cursor: (c: string) => {
          state.cursor = c
          return q
        },
        call: () => request(state.order, state.limit, state.cursor),
      }
      return q
    },
  }
}

describe("useOperations", () => {
  beforeEach(() => jest.clearAllMocks())

  it("returns normalized operations for an account", async () => {
    mockGetHorizonServer.mockReturnValue(fakeServer(1))
    const { result } = renderHook(() => useOperations({ address: ADDRESS }), { wrapper })
    await waitFor(() => expect(result.current.operations).toHaveLength(1))
    expect(result.current.operations[0]).toMatchObject({ type: "account_merge", into: OTHER })
    expect(result.current.error).toBeNull()
  })

  it("lists a transaction's operations when given a hash", async () => {
    const calls: string[] = []
    mockGetHorizonServer.mockReturnValue(fakeServer(2, calls))
    const { result } = renderHook(
      () => useOperations({ address: ADDRESS, transactionHash: TX_HASH }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.operations).toHaveLength(2))
    expect(calls).toEqual([`transaction:${TX_HASH}`])
  })

  it("shares one request between components", async () => {
    const calls: string[] = []
    mockGetHorizonServer.mockReturnValue(fakeServer(1, calls))
    const { result } = renderHook(
      () => [useOperations({ address: ADDRESS }), useOperations({ address: ADDRESS })] as const,
      { wrapper }
    )
    await waitFor(() => expect(result.current[1].operations).toHaveLength(1))
    expect(result.current[0].operations).toHaveLength(1)
    expect(calls).toHaveLength(1)
  })

  it("does not fetch without an address or a hash", async () => {
    const calls: string[] = []
    mockGetHorizonServer.mockReturnValue(fakeServer(1, calls))
    const { result } = renderHook(() => useOperations(), { wrapper })
    expect(result.current.operations).toEqual([])
    expect(result.current.loading).toBe(false)
    expect(calls).toEqual([])
  })

  it("keeps the right order through next and previous pages", async () => {
    mockGetHorizonServer.mockReturnValue(fakeServer(5))
    const { result } = renderHook(
      () => useOperations({ address: ADDRESS, limit: 2, order: "asc" }),
      { wrapper }
    )
    const ids = () => result.current.operations.map(op => op.id)

    await waitFor(() => expect(ids()).toEqual(["1", "2"]))
    expect(result.current.hasNext).toBe(true)
    expect(result.current.hasPrev).toBe(false)

    await act(() => result.current.fetchNext())
    expect(ids()).toEqual(["3", "4"])

    await act(() => result.current.fetchNext())
    expect(ids()).toEqual(["5"])
    expect(result.current.hasNext).toBe(false)

    await act(() => result.current.fetchPrev())
    expect(ids()).toEqual(["3", "4"])

    await act(() => result.current.fetchPrev())
    expect(ids()).toEqual(["1", "2"])
    expect(result.current.hasPrev).toBe(false)
  })

  it("passes an unknown operation type through", async () => {
    mockGetHorizonServer.mockReturnValue({
      operations: () => {
        const q = {
          forAccount: () => q,
          limit: () => q,
          order: () => q,
          call: async () => ({
            records: [record("1", "brand_new_type")],
            next: jest.fn(),
            prev: jest.fn(),
          }),
        }
        return q
      },
    })
    const { result } = renderHook(() => useOperations({ address: ADDRESS }), { wrapper })
    await waitFor(() => expect(result.current.operations).toHaveLength(1))
    expect(result.current.operations[0]).toMatchObject({
      type: "unknown",
      rawType: "brand_new_type",
    })
  })

  it("surfaces Horizon errors as StellarError", async () => {
    mockGetHorizonServer.mockReturnValue({
      operations: () => {
        const q = {
          forAccount: () => q,
          limit: () => q,
          order: () => q,
          call: () => Promise.reject({ response: { status: 400 } }),
        }
        return q
      },
    })
    const { result } = renderHook(() => useOperations({ address: ADDRESS, maxRetries: 0 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.code).toEqual(expect.any(String))
  })
})
