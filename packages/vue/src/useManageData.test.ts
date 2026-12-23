import { StellarError, type TransactionResult } from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useManageData } from "./useManageData"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  manageData: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { manageData, onlineManager } from "use-stellar/core"
const mockManageData = manageData as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock

afterEach(() => jest.clearAllMocks())

test("sets a data entry through the shared action", async () => {
  const outcome: TransactionResult = { hash: "data", status: "success" }
  mockManageData.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useManageData)

  await expect(state.setData("memo", "hello", { fee: "100" })).resolves.toEqual(outcome)
  expect(mockManageData).toHaveBeenCalledWith(expect.objectContaining({ network: "testnet" }), {
    name: "memo",
    value: "hello",
    fee: "100",
  })
  expect(state.result.value).toEqual(outcome)
  harness.dispose()
})

test("removeData maps the value to null and preserves a normalized error", async () => {
  const failure = new StellarError("WALLET_REQUEST_REJECTED", "signature rejected")
  mockManageData.mockRejectedValue(failure)
  const harness = createHarness()
  const state = harness.run(useManageData)

  await expect(state.removeData("memo")).rejects.toBe(failure)
  expect(mockManageData).toHaveBeenCalledWith(expect.anything(), { name: "memo", value: null })
  expect(state.error.value).toBe(failure)
  harness.dispose()
})

test("offline calls are rejected before the action and reset clears state", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useManageData)
  await expect(state.setData("memo", "hello")).rejects.toMatchObject({ code: "NETWORK_ERROR" })
  expect(mockManageData).not.toHaveBeenCalled()
  state.reset()
  expect(state.error.value).toBeNull()
  harness.dispose()
})
