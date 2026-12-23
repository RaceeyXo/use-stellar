import { describe, it, expect } from "vitest"
import { ref } from "vue"
import { createStellarTestHarness } from "../test/harness"
import { useOperations } from "../useOperations"

describe("useOperations (vue)", () => {
  it("is idle without address/transactionHash", () => {
    const harness = createStellarTestHarness({ network: "testnet" })
    let api: ReturnType<typeof useOperations> | undefined
    harness.runInScope(() => {
      api = useOperations({ address: ref(null) })
    })
    expect(api!.loading.value).toBe(false)
    expect(api!.operations.value).toEqual([])
    harness.dispose()
  })
})
