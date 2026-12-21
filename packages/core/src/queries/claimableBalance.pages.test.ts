import type { ClaimableBalance, ClaimPredicate, NetworkConfig } from "../types"
import { fetchClaimableBalancePage, isClaimable } from "./claimableBalance"

/**
 * A small in-memory Horizon `/claimable_balances` endpoint: records sorted by
 * paging token, `cursor` exclusive, `order` and `limit` honoured.
 */
let records: Array<Record<string, unknown>> = []
const requests: Array<{ limit?: number; order?: string; cursor?: string }> = []

function makeRecords(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `balance-${String(i).padStart(3, "0")}`,
    paging_token: String(i).padStart(6, "0"),
    asset: "native",
    amount: `${i + 1}.0000000`,
    last_modified_time: "2026-01-01T00:00:00Z",
    claimants: [{ destination: CLAIMANT, predicate: { unconditional: true } }],
  }))
}

function horizonRequest() {
  const state: { limit?: number; order?: string; cursor?: string } = {}
  const chain = {
    limit: (value: number) => ((state.limit = value), chain),
    order: (value: string) => ((state.order = value), chain),
    cursor: (value: string) => ((state.cursor = value), chain),
    call: async () => {
      requests.push({ ...state })
      const desc = state.order === "desc"
      const sorted = desc ? [...records].reverse() : records
      const after = state.cursor
        ? sorted.filter(r =>
            desc
              ? (r.paging_token as string) < state.cursor!
              : (r.paging_token as string) > state.cursor!
          )
        : sorted
      return { records: after.slice(0, state.limit ?? 10) }
    },
  }
  return chain
}

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: () => ({ claimableBalances: () => ({ claimant: () => horizonRequest() }) }),
}))

const CLAIMANT = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const OTHER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const config = { horizonUrl: "https://horizon-testnet.stellar.org" } as NetworkConfig

beforeEach(() => {
  records = makeRecords(25)
  requests.length = 0
})

describe("fetchClaimableBalancePage — paging", () => {
  it("pages through 25 balances forward and back without skipping or repeating one", async () => {
    const seen: string[] = []
    let page = await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: 10 })
    expect(page.hasPrev).toBe(false)
    const pages = [page]
    seen.push(...page.balances.map(b => b.id))
    while (page.hasNext) {
      page = await fetchClaimableBalancePage(config, {
        address: CLAIMANT,
        limit: 10,
        cursor: page.nextCursor!,
        direction: "next",
      })
      pages.push(page)
      seen.push(...page.balances.map(b => b.id))
    }
    expect(pages.map(p => p.balances.length)).toEqual([10, 10, 5])
    expect(seen).toEqual(records.map(r => r.id))
    expect(page.hasNext).toBe(false)
    expect(page.nextCursor).toBeNull()
    expect(page.hasPrev).toBe(true)

    // And back again: each previous page matches the one shown going forward.
    const back = await fetchClaimableBalancePage(config, {
      address: CLAIMANT,
      limit: 10,
      cursor: page.prevCursor!,
      direction: "prev",
    })
    expect(back.balances.map(b => b.id)).toEqual(pages[1].balances.map(b => b.id))
    expect(back.hasNext).toBe(true)
    expect(back.hasPrev).toBe(true)
    const first = await fetchClaimableBalancePage(config, {
      address: CLAIMANT,
      limit: 10,
      cursor: back.prevCursor!,
      direction: "prev",
    })
    expect(first.balances.map(b => b.id)).toEqual(pages[0].balances.map(b => b.id))
    expect(first.hasPrev).toBe(false)
    expect(first.prevCursor).toBeNull()
  })

  it("over-fetches by one so an exact multiple of the page size ends cleanly", async () => {
    records = makeRecords(20)
    const one = await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: 10 })
    const two = await fetchClaimableBalancePage(config, {
      address: CLAIMANT,
      limit: 10,
      cursor: one.nextCursor!,
    })
    expect(two.balances).toHaveLength(10)
    expect(two.hasNext).toBe(false)
    expect(requests[0]).toEqual({ limit: 11, order: "asc" })
  })

  it("falls back to an invalid limit's default and caps it at Horizon's maximum", async () => {
    await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: 0 })
    await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: Number.NaN })
    await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: 5000 })
    expect(requests.map(r => r.limit)).toEqual([11, 11, 200])
  })

  it("goes back to the first page when everything after a cursor has been claimed", async () => {
    const one = await fetchClaimableBalancePage(config, { address: CLAIMANT, limit: 10 })
    records = records.slice(0, 10)
    const two = await fetchClaimableBalancePage(config, {
      address: CLAIMANT,
      limit: 10,
      cursor: one.nextCursor!,
    })
    expect(two.balances.map(b => b.id)).toEqual(one.balances.map(b => b.id))
    expect(two.hasPrev).toBe(false)
  })

  it("normalizes Horizon predicates, keeping abs_before_epoch", async () => {
    records = [
      {
        ...makeRecords(1)[0],
        claimants: [
          {
            destination: CLAIMANT,
            predicate: {
              and: [
                { not: { abs_before: "2026-01-01T00:00:00Z", abs_before_epoch: "1767225600" } },
                { or: [{ unconditional: true }, { rel_before: 60 }] },
              ],
            },
          },
        ],
      },
    ]
    const page = await fetchClaimableBalancePage(config, { address: CLAIMANT })
    expect(page.balances[0].claimants[0].predicate).toEqual({
      and: [
        { not: { abs_before: "2026-01-01T00:00:00Z", abs_before_epoch: "1767225600" } },
        { or: [{ unconditional: true }, { rel_before: "60" }] },
      ],
    })
    expect(page.balances[0].lastModifiedTime).toBe("2026-01-01T00:00:00Z")
  })
})

describe("isClaimable", () => {
  const NOW = Date.parse("2026-06-01T00:00:00Z")
  const BEFORE = "2026-05-01T00:00:00Z"
  const AFTER = "2026-07-01T00:00:00Z"
  const balance = (predicate: ClaimPredicate, lastModifiedTime?: string): ClaimableBalance => ({
    id: "b",
    asset: "native",
    amount: "1",
    claimants: [{ destination: CLAIMANT, predicate }],
    lastModifiedTime,
  })

  it("is true for an unconditional claimant and false for anyone else", () => {
    expect(isClaimable(balance({ unconditional: true }), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance({ unconditional: true }), OTHER, NOW)).toBe(false)
  })

  it("checks abs_before against now, accepting a Date or epoch ms", () => {
    expect(isClaimable(balance({ abs_before: AFTER }), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance({ abs_before: BEFORE }), CLAIMANT, new Date(NOW))).toBe(false)
  })

  it("prefers abs_before_epoch, which stays exact for far-future limits", () => {
    const farFuture = {
      abs_before: "+292277026596-12-04T15:30:07Z",
      abs_before_epoch: "9223372036854",
    }
    expect(isClaimable(balance(farFuture), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance({ abs_before: "not a date" }), CLAIMANT, NOW)).toBe(false)
  })

  it("measures rel_before from lastModifiedTime and is false without it", () => {
    const created = "2026-05-31T23:59:00Z"
    expect(isClaimable(balance({ rel_before: "120" }, created), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance({ rel_before: "30" }, created), CLAIMANT, NOW)).toBe(false)
    expect(isClaimable(balance({ rel_before: "120" }), CLAIMANT, NOW)).toBe(false)
  })

  it("evaluates not, and, or, and nested combinations", () => {
    expect(isClaimable(balance({ not: { abs_before: BEFORE } }), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance({ not: { abs_before: AFTER } }), CLAIMANT, NOW)).toBe(false)
    expect(
      isClaimable(
        balance({ and: [{ unconditional: true }, { abs_before: BEFORE }] }),
        CLAIMANT,
        NOW
      )
    ).toBe(false)
    expect(
      isClaimable(balance({ or: [{ abs_before: BEFORE }, { abs_before: AFTER }] }), CLAIMANT, NOW)
    ).toBe(true)
    // A window: claimable after May 1st and before July 1st.
    const window: ClaimPredicate = {
      and: [{ not: { abs_before: BEFORE } }, { abs_before: AFTER }],
    }
    expect(isClaimable(balance(window), CLAIMANT, NOW)).toBe(true)
    expect(isClaimable(balance(window), CLAIMANT, Date.parse("2026-04-01T00:00:00Z"))).toBe(false)
    expect(
      isClaimable(
        balance({
          or: [{ and: [{ abs_before: BEFORE }] }, { not: { not: { unconditional: true } } }],
        }),
        CLAIMANT,
        NOW
      )
    ).toBe(true)
  })

  it("treats an unknown predicate shape as not claimable", () => {
    expect(
      isClaimable(balance({ mystery: true } as unknown as ClaimPredicate), CLAIMANT, NOW)
    ).toBe(false)
  })
})
