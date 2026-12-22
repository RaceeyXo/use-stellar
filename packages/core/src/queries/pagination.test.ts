import { keepHiddenRecord, splitOverfetchedPage, turnPage, type HorizonPage } from "./pagination"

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

describe("turnPage", () => {
  // Drives turnPage the way the hooks do: the first page comes from a fetcher
  // that over-fetches and wraps with keepHiddenRecord, and every step keeps the
  // returned page's links for the following step.
  async function browse(order: "asc" | "desc", total = 7, limit = 2) {
    const request = fakeHorizon(total)
    const first = keepHiddenRecord(await request(order, limit + 1), limit, order, (cursor, o) =>
      request(o, limit + 1, cursor)
    )
    const initial = splitOverfetchedPage(first.records, limit, false)
    let state = {
      page: first as HorizonPage<Rec>,
      shown: initial.records.map(r => r.paging_token),
      hasNext: initial.hasNext,
      hasPrev: false,
    }
    return {
      get state() {
        return state
      },
      async step(direction: "next" | "prev") {
        const turned = await turnPage(state.page[direction], direction, limit)
        state = {
          page: turned.page,
          shown: turned.records.map(r => r.paging_token),
          hasNext: turned.hasNext,
          hasPrev: turned.hasPrev,
        }
        return state.shown
      },
    }
  }

  it.each([
    ["asc", ["1", "2"], ["3", "4"]],
    ["desc", ["7", "6"], ["5", "4"]],
  ] as const)("page 1, next, prev shows page 1 again in %s order", async (order, one, two) => {
    const pages = await browse(order)
    expect(pages.state.shown).toEqual(one)
    expect(await pages.step("next")).toEqual(two)
    expect(await pages.step("prev")).toEqual(one)
    expect(pages.state.hasPrev).toBe(false)
    expect(pages.state.hasNext).toBe(true)
  })

  it.each([
    ["asc", ["3", "4"]],
    ["desc", ["5", "4"]],
  ] as const)("page 1, next, prev, next shows page 2 again in %s order", async (order, two) => {
    const pages = await browse(order)
    expect(await pages.step("next")).toEqual(two)
    await pages.step("prev")
    expect(await pages.step("next")).toEqual(two)
  })

  it.each([
    ["asc", [["1", "2"], ["3", "4"], ["5", "6"], ["7"]]],
    ["desc", [["7", "6"], ["5", "4"], ["3", "2"], ["1"]]],
  ] as const)(
    "walks to the end and back in %s order without skipping or reordering",
    async (order, expected) => {
      const pages = await browse(order)
      const forward = [pages.state.shown]
      while (pages.state.hasNext) forward.push(await pages.step("next"))
      expect(forward).toEqual(expected)

      // Back from the short last page, then forward and back again across
      // pages reached through prev links.
      const backward = [pages.state.shown]
      while (pages.state.hasPrev) backward.push(await pages.step("prev"))
      expect(backward).toEqual([...expected].reverse())
      expect(await pages.step("next")).toEqual(expected[1])
      expect(await pages.step("next")).toEqual(expected[2])
      expect(await pages.step("prev")).toEqual(expected[1])
    }
  )
})
