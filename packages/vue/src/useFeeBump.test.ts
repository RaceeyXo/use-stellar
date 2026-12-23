import { StellarError, type FeeBumpResult } from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useFeeBump } from "./useFeeBump"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  feeBump: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { feeBump, onlineManager } from "use-stellar/core"
const mockFeeBump = feeBump as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock
const options = { innerXdr: "signed-envelope", fee: "100" }

afterEach(() => jest.clearAllMocks())

test("wraps the signed envelope and exposes both transaction hashes", async () => {
  const outcome: FeeBumpResult = { hash: "outer", innerHash: "inner", status: "success" }
  mockFeeBump.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useFeeBump)

  await expect(state.feeBump(options)).resolves.toEqual(outcome)
  expect(mockFeeBump).toHaveBeenCalledWith(expect.objectContaining({ network: "testnet" }), options)
  expect(state.result.value).toEqual(outcome)
  harness.dispose()
})

test("projects a timeout as a pending result and rethrows other failures", async () => {
  const timeout = new StellarError("TX_TIMEOUT", "timed out", { hash: "outer" })
  Object.assign(timeout, { innerHash: "inner" })
  mockFeeBump.mockRejectedValue(timeout)
  const harness = createHarness()
  const state = harness.run(useFeeBump)

  await expect(state.feeBump(options)).rejects.toBe(timeout)
  expect(state.result.value).toEqual({ hash: "outer", innerHash: "inner", status: "pending" })
  harness.dispose()
})

test("rejects offline before invoking the action", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useFeeBump)
  await expect(state.feeBump(options)).rejects.toMatchObject({ code: "NETWORK_ERROR" })
  expect(mockFeeBump).not.toHaveBeenCalled()
  harness.dispose()
})
