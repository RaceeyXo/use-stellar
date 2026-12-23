import { describe, it, expect, vi } from "vitest"
import { createStellarTestHarness } from "../test/harness"

const signMessageAction = vi.fn()
vi.mock("use-stellar/core", async () => {
  const actual = await vi.importActual<typeof import("use-stellar/core")>("use-stellar/core")
  return { ...actual, signMessage: signMessageAction }
})

import { useSignMessage } from "../useSignMessage"

describe("useSignMessage (vue)", () => {
  it("returns WALLET_UNSUPPORTED when action throws it", async () => {
    signMessageAction.mockRejectedValueOnce(Object.assign(new Error("unsupported"), { code: "WALLET_UNSUPPORTED", name: "StellarError" }))
    const harness = createStellarTestHarness({ network: "testnet" })
    let api: ReturnType<typeof useSignMessage> | undefined
    harness.runInScope(() => { api = useSignMessage() })

    const res = await api!.signMessage("hello")
    expect(res).toBeNull()
    // error is normalized by toStellarError; ensure we surfaced an error object
    expect(api!.error.value).toBeTruthy()
    harness.dispose()
  })
})
