import { nextTick, ref } from "vue"
import { xdr } from "@stellar/stellar-sdk"
import * as core from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useContractData } from "./useContractData"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  getContractData: jest.fn(),
}))

const getContractData = core.getContractData as jest.MockedFunction<typeof core.getContractData>

const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const KEY = xdr.ScVal.scvSymbol("COUNTER")
const ENTRY = {
  value: 7,
  durability: "persistent",
  lastModifiedLedger: 100,
  liveUntilLedger: 200,
} as unknown as core.ContractDataEntry<number>

const harnesses: StellarTestHarness[] = []
function harness(): StellarTestHarness {
  const h = createStellarTestHarness({ network: "testnet" })
  harnesses.push(h)
  return h
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

beforeEach(() => getContractData.mockReset().mockResolvedValue(ENTRY))
afterEach(() => {
  for (const h of harnesses.splice(0)) {
    h.dispose()
    h.runtime.queryStore.clear()
  }
})

test("is idle until both a contract and a key are given", async () => {
  const h = harness()
  const result = h.run(() => useContractData({ contractId: CONTRACT_ID, key: undefined }))
  await flush()

  expect(result.data.value).toBeNull()
  expect(result.loading.value).toBe(false)
  expect(getContractData).not.toHaveBeenCalled()
})

test("reads the entry with the same arguments and cache key as React", async () => {
  const h = harness()
  const result = h.run(() => useContractData<number>({ contractId: CONTRACT_ID, key: KEY }))
  await flush()

  expect(getContractData).toHaveBeenCalledWith(h.runtime.networkConfig, {
    contractId: CONTRACT_ID,
    key: KEY,
    durability: "persistent",
  })
  expect(result.data.value).toEqual(ENTRY)
  const key = core.contractDataKey(
    h.runtime.networkConfig.sorobanUrl,
    "testnet",
    CONTRACT_ID,
    KEY.toXDR("base64"),
    "persistent"
  )
  expect(h.runtime.queryStore.getSnapshot(key)?.data).toEqual(ENTRY)
})

test("reads again when the key ref changes", async () => {
  const key = ref<xdr.ScVal>(KEY)
  const h = harness()
  h.run(() => useContractData({ contractId: CONTRACT_ID, key, durability: "temporary" }))
  await flush()

  key.value = xdr.ScVal.scvSymbol("OTHER")
  await nextTick()
  await flush()

  expect(getContractData).toHaveBeenCalledTimes(2)
  expect(getContractData).toHaveBeenLastCalledWith(
    h.runtime.networkConfig,
    expect.objectContaining({ key: key.value, durability: "temporary" })
  )
})

test("surfaces the core error code", async () => {
  getContractData.mockRejectedValue(core.createStellarError("NOT_FOUND", "No such entry."))
  const h = harness()
  const result = h.run(() => useContractData({ contractId: CONTRACT_ID, key: KEY, maxRetries: 0 }))
  await flush()

  expect(result.error.value?.code).toBe("NOT_FOUND")
  expect(result.data.value).toBeNull()
})
