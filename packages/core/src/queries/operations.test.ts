import { fetchOperationsPage, normalizeOperation } from "./operations"
import { turnPage } from "./pagination"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

import { getHorizonServer } from "../utils"

const mockGetHorizonServer = getHorizonServer as jest.Mock

// Testnet addresses only.
const ADDRESS = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"
const OTHER = "GCO65JSAJYT47G3CA7BY24IWQGAAQM35KX4ZZUVN3UETSDFEKXEXKV6M"
const ISSUER = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const CONTRACT = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const TX_HASH = "a".repeat(64)

const NETWORK = { network: "testnet" } as unknown as Parameters<typeof fetchOperationsPage>[0]

const base = (type: string, extra: Record<string, unknown> = {}) => ({
  id: "1",
  paging_token: "1",
  type,
  type_i: 0,
  source_account: ADDRESS,
  created_at: "2024-01-01T00:00:00Z",
  transaction_hash: TX_HASH,
  transaction_successful: true,
  ...extra,
})

describe("normalizeOperation", () => {
  it("normalizes a payment", () => {
    const op = normalizeOperation(
      base("payment", {
        from: ADDRESS,
        to: OTHER,
        amount: "5.0000000",
        asset_type: "credit_alphanum4",
        asset_code: "USD",
        asset_issuer: ISSUER,
      })
    )
    expect(op).toMatchObject({
      type: "payment",
      id: "1",
      txHash: TX_HASH,
      sourceAccount: ADDRESS,
      successful: true,
      from: ADDRESS,
      to: OTHER,
      amount: "5.0000000",
      asset: { code: "USD", issuer: ISSUER },
    })
  })

  it("normalizes create_account and account_merge", () => {
    expect(
      normalizeOperation(
        base("create_account", { funder: ADDRESS, account: OTHER, starting_balance: "2.0000000" })
      )
    ).toMatchObject({
      type: "create_account",
      funder: ADDRESS,
      account: OTHER,
      startingBalance: "2.0000000",
    })
    expect(normalizeOperation(base("account_merge", { into: OTHER }))).toMatchObject({
      type: "account_merge",
      into: OTHER,
    })
  })

  it("normalizes a path payment with both assets", () => {
    expect(
      normalizeOperation(
        base("path_payment_strict_send", {
          from: ADDRESS,
          to: OTHER,
          amount: "9.0000000",
          asset_type: "credit_alphanum4",
          asset_code: "USD",
          asset_issuer: ISSUER,
          source_amount: "10.0000000",
          source_asset_type: "native",
        })
      )
    ).toMatchObject({
      type: "path_payment_strict_send",
      amount: "9.0000000",
      asset: { code: "USD", issuer: ISSUER },
      sourceAmount: "10.0000000",
      sourceAsset: "XLM",
    })
  })

  it("normalizes a new trustline and a removed one", () => {
    const added = normalizeOperation(
      base("change_trust", {
        asset_type: "credit_alphanum4",
        asset_code: "USD",
        asset_issuer: ISSUER,
        trustor: ADDRESS,
        trustee: ISSUER,
        limit: "922337203685.4775807",
      })
    )
    expect(added).toMatchObject({
      type: "change_trust",
      trustor: ADDRESS,
      asset: { code: "USD", issuer: ISSUER },
      limit: "922337203685.4775807",
      removed: false,
    })
    const removed = normalizeOperation(
      base("change_trust", {
        asset_type: "credit_alphanum4",
        asset_code: "USD",
        asset_issuer: ISSUER,
        trustor: ADDRESS,
        limit: "0.0000000",
      })
    )
    expect(removed).toMatchObject({ type: "change_trust", removed: true })
  })

  it("normalizes a pool-share trustline", () => {
    expect(
      normalizeOperation(
        base("change_trust", {
          asset_type: "liquidity_pool_shares",
          liquidity_pool_id: "b".repeat(64),
          trustor: ADDRESS,
          limit: "100.0000000",
        })
      )
    ).toMatchObject({
      type: "change_trust",
      asset: "liquidity_pool_shares",
      liquidityPoolId: "b".repeat(64),
    })
  })

  it.each(["manage_sell_offer", "manage_buy_offer", "create_passive_sell_offer"])(
    "normalizes %s",
    type => {
      expect(
        normalizeOperation(
          base(type, {
            offer_id: 42,
            amount: "3.0000000",
            price: "0.5000000",
            price_r: { n: 1, d: 2 },
            selling_asset_type: "native",
            buying_asset_type: "credit_alphanum4",
            buying_asset_code: "USD",
            buying_asset_issuer: ISSUER,
          })
        )
      ).toMatchObject({
        type,
        offerId: "42",
        amount: "3.0000000",
        price: "0.5000000",
        selling: "XLM",
        buying: { code: "USD", issuer: ISSUER },
      })
    }
  )

  it("normalizes set_options", () => {
    expect(
      normalizeOperation(
        base("set_options", {
          home_domain: "example.com",
          master_key_weight: 1,
          low_threshold: 1,
          med_threshold: 2,
          high_threshold: 3,
          signer_key: OTHER,
          signer_weight: 1,
          set_flags_s: ["auth_required_flag"],
          clear_flags_s: ["auth_revocable_flag"],
        })
      )
    ).toMatchObject({
      type: "set_options",
      homeDomain: "example.com",
      masterKeyWeight: 1,
      thresholds: { low: 1, medium: 2, high: 3 },
      signer: { key: OTHER, weight: 1 },
      setFlags: ["auth_required_flag"],
      clearFlags: ["auth_revocable_flag"],
    })
  })

  it("normalizes set_options with nothing set", () => {
    const op = normalizeOperation(base("set_options"))
    expect(op).toMatchObject({ type: "set_options", setFlags: [], clearFlags: [] })
    if (op.type !== "set_options") throw new Error("unexpected type")
    expect(op.signer).toBeUndefined()
    expect(op.thresholds).toBeUndefined()
  })

  it("normalizes a contract call", () => {
    expect(
      normalizeOperation(
        base("invoke_host_function", {
          function: "HostFunctionTypeHostFunctionTypeInvokeContract",
          address: CONTRACT,
          parameters: [{ type: "Sym", value: "AAAADwAAAAh0cmFuc2Zlcg==" }],
          asset_balance_changes: [],
        })
      )
    ).toMatchObject({
      type: "invoke_host_function",
      function: "HostFunctionTypeHostFunctionTypeInvokeContract",
      contractId: CONTRACT,
      parameters: [{ type: "Sym", value: "AAAADwAAAAh0cmFuc2Zlcg==" }],
      balanceChanges: [],
    })
  })

  it("passes an unknown type through with its raw record and does not throw", () => {
    const raw = base("some_future_operation", { surprise: true })
    const op = normalizeOperation(raw)
    expect(op).toMatchObject({ type: "unknown", rawType: "some_future_operation", id: "1" })
    expect(op.raw).toBe(raw)
  })

  it("keeps the raw record on known types too", () => {
    const raw = base("account_merge", { into: OTHER })
    expect(normalizeOperation(raw).raw).toBe(raw)
  })
})

// A fake Horizon operations collection "1".."total" that answers like Horizon.
function fakeServer(total: number) {
  const all = Array.from({ length: total }, (_, i) =>
    base("account_merge", { id: String(i + 1), paging_token: String(i + 1), into: OTHER })
  )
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
  const scopes: string[] = []
  const operations = () => {
    const state: { order: "asc" | "desc"; limit: number; cursor?: string } = {
      order: "asc",
      limit: 10,
    }
    const q = {
      forAccount: (id: string) => {
        scopes.push(`account:${id}`)
        return q
      },
      forTransaction: (id: string) => {
        scopes.push(`transaction:${id}`)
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
  }
  return { server: { operations }, scopes }
}

describe("fetchOperationsPage", () => {
  it("filters by account", async () => {
    const fake = fakeServer(3)
    mockGetHorizonServer.mockReturnValue(fake.server)
    await fetchOperationsPage(NETWORK, { address: ADDRESS, limit: 2, order: "asc" })
    expect(fake.scopes).toEqual([`account:${ADDRESS}`])
  })

  it("filters by transaction hash", async () => {
    const fake = fakeServer(3)
    mockGetHorizonServer.mockReturnValue(fake.server)
    await fetchOperationsPage(NETWORK, { transactionHash: TX_HASH, limit: 2, order: "asc" })
    expect(fake.scopes).toEqual([`transaction:${TX_HASH}`])
  })

  it("rejects a call with neither an account nor a transaction", async () => {
    mockGetHorizonServer.mockReturnValue(fakeServer(1).server)
    await expect(fetchOperationsPage(NETWORK, { limit: 2, order: "asc" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })

  it("keeps the right order going forward and back", async () => {
    mockGetHorizonServer.mockReturnValue(fakeServer(5).server)
    const limit = 2
    const first = await fetchOperationsPage(NETWORK, { address: ADDRESS, limit, order: "asc" })
    expect(first.records.map(r => r.id)).toEqual(["1", "2"])
    expect(first.hasNext).toBe(true)
    expect(first.hasPrev).toBe(false)

    const second = await turnPage(first.nextCursor, "next", limit)
    expect(second.records.map(r => r.id)).toEqual(["3", "4"])

    const third = await turnPage(() => second.page.next(), "next", limit)
    expect(third.records.map(r => r.id)).toEqual(["5"])
    expect(third.hasNext).toBe(false)

    const back = await turnPage(() => third.page.prev(), "prev", limit)
    expect(back.records.map(r => r.id)).toEqual(["3", "4"])
    expect(back.hasPrev).toBe(true)

    const start = await turnPage(() => back.page.prev(), "prev", limit)
    expect(start.records.map(r => r.id)).toEqual(["1", "2"])
    expect(start.hasPrev).toBe(false)
  })

  it("keeps the right order for a descending list", async () => {
    mockGetHorizonServer.mockReturnValue(fakeServer(5).server)
    const limit = 2
    const first = await fetchOperationsPage(NETWORK, { address: ADDRESS, limit, order: "desc" })
    expect(first.records.map(r => r.id)).toEqual(["5", "4"])
    const second = await turnPage(first.nextCursor, "next", limit)
    expect(second.records.map(r => r.id)).toEqual(["3", "2"])
    const back = await turnPage(() => second.page.prev(), "prev", limit)
    expect(back.records.map(r => r.id)).toEqual(["5", "4"])
  })

  it("maps Horizon failures to a StellarError", async () => {
    mockGetHorizonServer.mockReturnValue({
      operations: () => {
        const q = {
          forAccount: () => q,
          limit: () => q,
          order: () => q,
          call: () => Promise.reject({ response: { status: 404 } }),
        }
        return q
      },
    })
    await expect(
      fetchOperationsPage(NETWORK, { address: ADDRESS, limit: 2, order: "asc" })
    ).rejects.toMatchObject({ code: expect.any(String) })
  })
})
