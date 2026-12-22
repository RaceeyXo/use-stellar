import {
  keepHiddenRecord,
  restorePrevPage,
  splitOverfetchedPage,
  splitPrevOverfetchedPage,
  type HorizonPage,
} from "./pagination"

type Rec = { paging_token: string }

// A fake Horizon collection of records "1".."total", answering like Horizon:
// `limit` records after `cursor` in `order`, with a next link that starts
// after the last record returned and a prev link that flips the order.
function fakeHorizon(total: number) {
  const all = Array.from({ length: total }, (_, i) => ({ paging_token: String(i + 1) }))
  const request = async (
    order: "asc" | "desc",
    limit: number,
    cursor?: string
  ): Promise<HorizonPage<Rec>> => {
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
  return request
}

async function walkForward(total: number, limit: number) {
  const request = fakeHorizon(total)
  let page = keepHiddenRecord(await request("asc", limit + 1), limit, "asc", (cursor, order) =>
    request(order, limit + 1, cursor)
  )
  const seen: string[] = []
  for (;;) {
    const split = splitOverfetchedPage(page.records, limit, seen.length > 0)
    seen.push(...split.records.map(r => r.paging_token))
    if (!split.hasNext) return seen
    page = await page.next()
  }
}

describe("keepHiddenRecord", () => {
  it("shows every record exactly once when paging forward", async () => {
    expect(await walkForward(5, 2)).toEqual(["1", "2", "3", "4", "5"])
  })

  it("ends on a full last page when the total is a multiple of the limit", async () => {
    expect(await walkForward(4, 2)).toEqual(["1", "2", "3", "4"])
  })

  it("would skip a record without the wrapper", async () => {
    const request = fakeHorizon(5)
    const first = await request("asc", 3)
    const second = await first.next()
    // Horizon's own link starts after the hidden third record.
    expect(second.records[0].paging_token).toBe("4")
  })

  it("leaves prev links alone, since the first record is always shown", async () => {
    const request = fakeHorizon(6)
    const fetchAfter = (cursor: string, order: "asc" | "desc") => request(order, 3, cursor)
    const first = keepHiddenRecord(await request("asc", 3), 2, "asc", fetchAfter)
    const second = await first.next()
    expect(second.records.map(r => r.paging_token)).toEqual(["3", "4", "5"])
    const back = await second.prev()
    expect(back.records.map(r => r.paging_token)).toEqual(["2", "1"])
  })
})

describe("restorePrevPage", () => {
  async function pageTokens(page: HorizonPage<Rec>, limit: number) {
    return splitOverfetchedPage(page.records, limit, false).records.map(r => r.paging_token)
  }

  it.each(["asc", "desc"] as const)(
    "page 1, next, prev shows page 1 again in %s order",
    async order => {
      const request = fakeHorizon(6)
      const first = await request(order, 3)
      const shownFirst = await pageTokens(first, 2)
      const second = await first.next()
      const restored = restorePrevPage(await second.prev())
      const shownBack = splitPrevOverfetchedPage(restored.records, 2).records.map(r => r.paging_token)
      expect(shownBack).toEqual(shownFirst)
    }
  )

  it.each(["asc", "desc"] as const)(
    "page 1, next, prev, next shows page 2 again in %s order",
    async order => {
      const request = fakeHorizon(6)
      const first = await request(order, 3)
      const second = await first.next()
      const shownSecond = splitOverfetchedPage(second.records, 2, true).records.map(r => r.paging_token)
      const restored = restorePrevPage(await second.prev())
      const again = await restored.next()
      const shownAgain = splitOverfetchedPage(again.records, 2, true).records.map(r => r.paging_token)
      expect(shownAgain).toEqual(shownSecond)
    }
  )
})

