import { ref } from "vue"
import * as core from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useOperations } from "./useOperations"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchOperationsPage: jest.fn(),
}))

const fetchOperationsPage = core.fetchOperationsPage as jest.MockedFunction<
  typeof core.fetchOperationsPage
>

const ADDRESS = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const TX_HASH = "a".repeat(64)

function raw(id: string): core.RawOperationRecord {
  return {
    id,
    paging_token: id,
    type: "payment",
    type_i: 1,
    source_account: ADDRESS,
    created_at: "2026-01-01T00:00:00Z",
    transaction_hash: TX_HASH,
    transaction_successful: true,
  } as unknown as core.RawOperationRecord
}

function page(ids: string[], next: string[] = []): core.OperationsPageResult {
  return {
    records: ids.map(id => core.normalizeOperation(raw(id))),
    nextCursor: async () =>
      ({
        records: next.map(raw),
        next: async () => ({ records: [] }),
        prev: async () => ({ records: [] }),
      }) as unknown as core.HorizonPage<core.RawOperationRecord>,
    prevCursor: async () =>
      ({ records: [] }) as unknown as core.HorizonPage<core.RawOperationRecord>,
    hasNext: next.length > 0,
    hasPrev: false,
  }
}

const harnesses: StellarTestHarness[] = []
function harness(): StellarTestHarness {
  const h = createStellarTestHarness({ network: "testnet" })
  harnesses.push(h)
  return h
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

beforeEach(() => fetchOperationsPage.mockReset())
afterEach(() => {
  for (const h of harnesses.splice(0)) {
    h.dispose()
    h.runtime.queryStore.clear()
  }
})

test("is idle without an address or a transaction hash", async () => {
  const h = harness()
  const result = h.run(() => useOperations({ address: ref(null) }))
  await flush()

  expect(result.loading.value).toBe(false)
  expect(result.operations.value).toEqual([])
  expect(result.error.value).toBeNull()
  expect(fetchOperationsPage).not.toHaveBeenCalled()
})

test("lists an account's operations with the same arguments as React", async () => {
  fetchOperationsPage.mockResolvedValue(page(["1", "2"]))
  const h = harness()
  const result = h.run(() => useOperations({ address: ADDRESS, limit: 2 }))
  await flush()

  expect(fetchOperationsPage).toHaveBeenCalledWith(h.runtime.networkConfig, {
    address: ADDRESS,
    transactionHash: null,
    limit: 2,
    order: "desc",
    cursor: undefined,
  })
  expect(result.operations.value.map(op => op.id)).toEqual(["1", "2"])
  expect(result.loading.value).toBe(false)
})

test("lists one transaction's operations when a hash is given, over the address", async () => {
  fetchOperationsPage.mockResolvedValue(page(["9"]))
  const h = harness()
  h.run(() => useOperations({ address: ADDRESS, transactionHash: () => TX_HASH }))
  await flush()

  expect(fetchOperationsPage).toHaveBeenCalledWith(
    h.runtime.networkConfig,
    expect.objectContaining({ transactionHash: TX_HASH })
  )
})

test("caches the first page under the same key as React", async () => {
  fetchOperationsPage.mockResolvedValue(page(["1"]))
  const h = harness()
  h.run(() => useOperations({ address: ADDRESS }))
  await flush()

  const key = core.operationsKey(
    h.runtime.networkConfig.horizonUrl,
    "testnet",
    "account",
    ADDRESS,
    10,
    "desc",
    undefined
  )
  expect(h.runtime.queryStore.getSnapshot(key)?.data).toBeDefined()
})

test("surfaces the core error code", async () => {
  fetchOperationsPage.mockRejectedValue(
    core.createStellarError("ACCOUNT_NOT_FOUND", "Account not found.")
  )
  const h = harness()
  const result = h.run(() => useOperations({ address: ADDRESS, maxRetries: 0 }))
  await flush()

  expect(result.error.value?.code).toBe("ACCOUNT_NOT_FOUND")
  expect(result.operations.value).toEqual([])
})

test("fetchNext loads the next page", async () => {
  fetchOperationsPage.mockResolvedValue(page(["1"], ["2"]))
  const h = harness()
  const result = h.run(() => useOperations({ address: ADDRESS, limit: 1 }))
  await flush()
  expect(result.hasNext.value).toBe(true)

  await result.fetchNext()
  expect(result.operations.value.map(op => op.id)).toEqual(["2"])
  expect(result.loading.value).toBe(false)
})
