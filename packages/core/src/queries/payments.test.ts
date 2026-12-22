import { fetchPaymentsPage } from "./payments"
import { fetchTransactionHistoryPage } from "./transactionHistory"
import { splitOverfetchedPage } from "./pagination"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

import { getHorizonServer } from "../utils"

const mockGetHorizonServer = getHorizonServer as jest.Mock

// Testnet address — never use mainnet addresses in tests.
const ADDRESS = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"

type Rec = {
  id: string
  hash: string
  paging_token: string
  type: string
  from: string
  to: string
}

// A fake Horizon payments collection "1".."total". It answers like Horizon:
// `limit` records after `cursor` in `order`, with a next link that starts
// after the last record it returned and a prev link that flips the order.
function fakeServer(total: number) {
  const all: Rec[] = Array.from({ length: total }, (_, i) => ({
    id: String(i + 1),
    hash: String(i + 1),
    paging_token: String(i + 1),
    type: "payment",
    from: ADDRESS,
    to: ADDRESS,
  }))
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
  const builder = () => {
    const state: { order: "asc" | "desc"; limit: number; cursor?: string } = {
      order: "asc",
      limit: 10,
    }
    const q = {
      forAccount: () => q,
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
  }
  return { payments: builder, transactions: builder }
}

const NETWORK = { network: "testnet" } as unknown as Parameters<typeof fetchPaymentsPage>[0]

describe("fetchPaymentsPage paging", () => {
  it("shows every payment exactly once when paging forward through 2 * limit + 1 records", async () => {
    const limit = 2
    mockGetHorizonServer.mockReturnValue(fakeServer(2 * limit + 1))

    const first = await fetchPaymentsPage(NETWORK, { address: ADDRESS, limit, order: "asc" })
    const seen = first.records.map(r => r.id)
    expect(first.hasNext).toBe(true)

    // Follow the next link handed back to the caller, one page at a time.
    let raw = await first.nextCursor()
    for (;;) {
      const split = splitOverfetchedPage(raw.records as unknown as Rec[], limit, true)
      seen.push(...split.records.map(r => r.id))
      if (!split.hasNext) break
      raw = await raw.next()
    }

    expect(seen.join(",")).toBe("1,2,3,4,5")
  })

  it("does the same in descending order", async () => {
    const limit = 2
    mockGetHorizonServer.mockReturnValue(fakeServer(2 * limit + 1))

    const first = await fetchPaymentsPage(NETWORK, { address: ADDRESS, limit, order: "desc" })
    const seen = first.records.map(r => r.id)
    let raw = await first.nextCursor()
    for (;;) {
      const split = splitOverfetchedPage(raw.records as unknown as Rec[], limit, true)
      seen.push(...split.records.map(r => r.id))
      if (!split.hasNext) break
      raw = await raw.next()
    }

    expect(seen.join(",")).toBe("5,4,3,2,1")
  })
})

describe("fetchTransactionHistoryPage paging", () => {
  it("shows every transaction exactly once across page boundaries", async () => {
    const limit = 2
    mockGetHorizonServer.mockReturnValue(fakeServer(2 * limit + 1))

    const first = await fetchTransactionHistoryPage(NETWORK, {
      address: ADDRESS,
      limit,
      order: "asc",
    })
    const seen = first.records.map(r => r.hash)
    let raw = await first.nextCursor!()
    for (;;) {
      const split = splitOverfetchedPage(raw.records as unknown as Rec[], limit, true)
      seen.push(...split.records.map(r => r.id))
      if (!split.hasNext) break
      raw = await raw.next()
    }

    expect(seen.join(",")).toBe("1,2,3,4,5")
  })
})
