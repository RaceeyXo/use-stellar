import { createStellarTestHarness } from "./test-utils"
import { useOffers } from "./useOffers"

jest.mock("@stellar/stellar-sdk", () => {
  const actual = jest.requireActual("@stellar/stellar-sdk")
  return { ...actual, Horizon: { ...actual.Horizon, Server: jest.fn() } }
})

import { Horizon } from "@stellar/stellar-sdk"

const MockHorizonServer = Horizon.Server as unknown as jest.Mock

const TESTNET_ACCOUNT = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const TESTNET_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

const call = jest.fn()
const forAccount = jest.fn()
const limit = jest.fn()
const order = jest.fn()
const cursor = jest.fn()
const builder = { forAccount, limit, order, cursor, call }

function offerRecord(id: number) {
  return {
    id,
    paging_token: String(id),
    seller: TESTNET_ACCOUNT,
    amount: "10",
    price: "2.0000000",
    price_r: { n: 2, d: 1 },
    selling: { asset_type: "native" },
    buying: {
      asset_type: "credit_alphanum4",
      asset_code: "USDC",
      asset_issuer: TESTNET_ISSUER,
    },
  }
}

function page(ids: number[], links: { next?: jest.Mock; prev?: jest.Mock } = {}) {
  return {
    records: ids.map(offerRecord),
    next: links.next ?? jest.fn(),
    prev: links.prev ?? jest.fn(),
  }
}

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  for (const mock of [call, forAccount, limit, order, cursor, MockHorizonServer]) {
    mock.mockReset()
  }
  for (const step of [forAccount, limit, order, cursor]) step.mockReturnValue(builder)
  MockHorizonServer.mockImplementation(() => ({ offers: () => builder }))
  call.mockResolvedValue(page([100]))
})

test("requests limit+1 and hasNext is false when exactly limit offers are returned", async () => {
  call.mockResolvedValue(page([100]))
  const harness = createStellarTestHarness()
  const result = harness.run(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }))
  await flush()

  expect(limit).toHaveBeenCalledWith(2)
  expect(result.offers.value).toHaveLength(1)
  expect(result.offers.value[0]?.id).toBe("100")
  expect(result.hasNext.value).toBe(false)
  expect(result.hasPrev.value).toBe(false)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("hasNext is true and only limit offers are visible when limit+1 are returned", async () => {
  call.mockResolvedValue(page([100, 101]))
  const harness = createStellarTestHarness()
  const result = harness.run(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }))
  await flush()

  expect(result.offers.value).toHaveLength(1)
  expect(result.offers.value[0]?.id).toBe("100")
  expect(result.hasNext.value).toBe(true)
  expect(result.hasPrev.value).toBe(false)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("fetchNext and fetchPrev split overfetched pages to the requested limit", async () => {
  // Horizon answers a prev link in the inverted order: 100, then the extra 99.
  const prevFromSecond = jest.fn(async () => page([100, 99]))
  const horizonNext = jest.fn()
  const secondPage = page([101, 102], { prev: prevFromSecond })
  call
    .mockResolvedValueOnce(page([100, 101], { next: horizonNext }))
    .mockResolvedValueOnce(secondPage)

  const harness = createStellarTestHarness()
  const result = harness.run(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }))
  await flush()

  await result.fetchNext()
  // The next page starts after offer 100, the last one shown, so the
  // over-fetched offer 101 is shown instead of skipped.
  expect(cursor).toHaveBeenCalledWith("100")
  expect(horizonNext).not.toHaveBeenCalled()
  expect(result.offers.value.map(offer => offer.id)).toEqual(["101"])
  expect(result.hasNext.value).toBe(true)
  expect(result.hasPrev.value).toBe(true)

  await result.fetchPrev()
  expect(result.offers.value.map(offer => offer.id)).toEqual(["100"])
  expect(result.hasNext.value).toBe(true)
  expect(result.hasPrev.value).toBe(true)

  harness.dispose()
  harness.runtime.queryStore.clear()
})
