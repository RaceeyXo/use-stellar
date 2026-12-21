import { ref } from "vue"
import * as core from "use-stellar/core"
import { createStellarTestHarness } from "./test-utils"
import { useClaimableBalance } from "./useClaimableBalance"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchClaimableBalancePage: jest.fn(),
}))

const fetchClaimableBalancePage = core.fetchClaimableBalancePage as jest.MockedFunction<
  typeof core.fetchClaimableBalancePage
>
/** Shorthand used by the single-page tests below. */
const fetchClaimableBalances = fetchClaimableBalancePage
const onePage = (balances: core.ClaimableBalance[]): core.ClaimableBalancePage => ({
  balances,
  hasNext: false,
  hasPrev: false,
  nextCursor: null,
  prevCursor: null,
})
const ADDR_A = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const ADDR_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const BALANCE: core.ClaimableBalance = {
  id: "00000000abc",
  asset: "native",
  amount: "12.5000000",
  claimants: [{ destination: ADDR_A, predicate: { unconditional: true } }],
  sponsor: ADDR_B,
}

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => fetchClaimableBalancePage.mockReset().mockResolvedValue(onePage([BALANCE])))

test.each([
  ["static", ADDR_A],
  ["ref", ref(ADDR_A)],
  ["getter", () => ADDR_A],
])("resolves a %s address and returns normalized fields", async (_kind, address) => {
  const harness = createStellarTestHarness()
  const result = harness.run(() => useClaimableBalance({ address }))
  await flush()

  expect(result.balances.value).toEqual([BALANCE])
  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeNull()
  expect(fetchClaimableBalances).toHaveBeenCalledWith(harness.runtime.networkConfig, {
    address: ADDR_A,
    limit: 10,
    cursor: undefined,
    direction: "next",
  })
  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("defaults to the connected wallet and follows connect and disconnect", async () => {
  const harness = createStellarTestHarness()
  const result = harness.run(() => useClaimableBalance())
  expect(result.loading.value).toBe(false)
  expect(fetchClaimableBalances).not.toHaveBeenCalled()

  harness.runtime.setWalletAddress(ADDR_A)
  await flush()
  expect(fetchClaimableBalances).toHaveBeenCalledTimes(1)
  expect(result.balances.value).toEqual([BALANCE])

  harness.runtime.setWalletAddress(null)
  await flush()
  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeNull()
  expect(result.balances.value).toEqual([])
  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("switches cache keys, forwards staleTime, and releases subscriptions", async () => {
  const harness = createStellarTestHarness()
  const address = ref(ADDR_A)
  const staleTime = ref(5_000)
  const result = harness.run(() => useClaimableBalance({ address, staleTime }))
  await flush()
  const oldKey = [
    ...core.claimableBalanceKey(
      harness.runtime.networkConfig.horizonUrl,
      harness.runtime.networkConfig.network,
      ADDR_A
    ),
    10,
    "next",
    "",
  ]
  expect(harness.runtime.queryStore.getSnapshot(oldKey)?.subscribers).toBe(1)

  address.value = ADDR_B
  await flush()
  const newKey = [
    ...core.claimableBalanceKey(
      harness.runtime.networkConfig.horizonUrl,
      harness.runtime.networkConfig.network,
      ADDR_B
    ),
    10,
    "next",
    "",
  ]
  expect(harness.runtime.queryStore.getSnapshot(oldKey)?.subscribers).toBe(0)
  expect(harness.runtime.queryStore.getSnapshot(newKey)?.subscribers).toBe(1)
  await result.refetch()
  expect(fetchClaimableBalances).toHaveBeenCalledTimes(3)

  harness.dispose()
  expect(harness.runtime.queryStore.getSnapshot(newKey)?.subscribers).toBe(0)
  harness.runtime.queryStore.clear()
})

test("preserves core StellarError codes", async () => {
  const expected = new core.StellarError("VALIDATION_ERROR")
  fetchClaimableBalances.mockRejectedValueOnce(expected)
  const harness = createStellarTestHarness()
  const result = harness.run(() => useClaimableBalance({ address: ADDR_A }))
  await flush()
  expect(result.error.value).toBe(expected)
  expect(result.error.value?.code).toBe("VALIDATION_ERROR")
  harness.dispose()
  harness.runtime.queryStore.clear()
})

/** A 25-balance account served page by page, like Horizon with an exclusive cursor. */
function serve(count: number) {
  const all = Array.from({ length: count }, (_, i) => ({
    ...BALANCE,
    id: `b-${String(i).padStart(3, "0")}`,
  }))
  fetchClaimableBalancePage.mockImplementation(async (_config, params) => {
    const limit = params.limit ?? 10
    const at = params.cursor ? Number(params.cursor) : params.direction === "prev" ? 0 : -1
    const start = params.direction === "prev" ? Math.max(0, at - limit) : at + 1
    const page = all.slice(start, start + limit)
    return {
      balances: page,
      hasNext: start + limit < all.length,
      hasPrev: start > 0,
      nextCursor: start + limit < all.length ? String(start + page.length - 1) : null,
      prevCursor: start > 0 ? String(start) : null,
    }
  })
  return all.map(b => b.id)
}

test("pages through 25 balances with fetchNext and back with fetchPrev", async () => {
  const ids = serve(25)
  const harness = createStellarTestHarness()
  const result = harness.run(() => useClaimableBalance({ address: ADDR_A }))
  await flush()
  const seen = result.balances.value.map(b => b.id)
  expect(result.hasPrev.value).toBe(false)

  await result.fetchNext()
  await flush()
  seen.push(...result.balances.value.map(b => b.id))
  await result.fetchNext()
  await flush()
  seen.push(...result.balances.value.map(b => b.id))
  expect(seen).toEqual(ids)
  expect(result.hasNext.value).toBe(false)

  await result.fetchPrev()
  await flush()
  expect(result.balances.value.map(b => b.id)).toEqual(ids.slice(10, 20))
  expect(result.hasPrev.value).toBe(true)
  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("an address switch goes back to page one of the new address", async () => {
  serve(25)
  const harness = createStellarTestHarness()
  const address = ref(ADDR_A)
  const result = harness.run(() => useClaimableBalance({ address }))
  await flush()
  await result.fetchNext()
  await flush()
  expect(result.balances.value[0].id).toBe("b-010")

  address.value = ADDR_B
  await flush()
  expect(result.balances.value[0].id).toBe("b-000")
  expect(fetchClaimableBalancePage).toHaveBeenLastCalledWith(harness.runtime.networkConfig, {
    address: ADDR_B,
    limit: 10,
    cursor: undefined,
    direction: "next",
  })
  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("a failed page move keeps the current page and reports the error", async () => {
  serve(25)
  const harness = createStellarTestHarness()
  const result = harness.run(() => useClaimableBalance({ address: ADDR_A }))
  await flush()
  const first = result.balances.value.map(b => b.id)

  fetchClaimableBalancePage.mockRejectedValueOnce(new core.StellarError("NETWORK_ERROR"))
  await result.fetchNext()
  await flush()
  expect(result.balances.value.map(b => b.id)).toEqual(first)
  expect(result.error.value?.code).toBe("NETWORK_ERROR")
  expect(result.isStale.value).toBe(true)
  expect(result.loading.value).toBe(false)
  harness.dispose()
  harness.runtime.queryStore.clear()
})
