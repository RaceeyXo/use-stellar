import { describe, it, expect } from "vitest"
import { ref } from "vue"
import { createStellarTestHarness } from "../test/harness"
import { useContractData } from "../useContractData"

describe("useContractData (vue)", () => {
  it("is idle when contractId/key are missing", () => {
    const harness = createStellarTestHarness({ network: "testnet" })
    let api: ReturnType<typeof useContractData> | undefined
    harness.runInScope(() => {
      api = useContractData({ contractId: ref(undefined), key: ref(undefined) })
    })
    expect(api!.loading.value).toBe(false)
    expect(api!.data.value).toBeNull()
    harness.dispose()
  })
})
