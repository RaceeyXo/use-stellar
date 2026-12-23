import { StellarError, type AccountMergeResult } from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useAccountMerge } from "./useAccountMerge"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  accountMerge: jest.fn(),
  isBrowser: jest.fn(() => true),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { accountMerge, onlineManager } from "use-stellar/core"
const mockMerge = accountMerge as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock
const options = { destination: "G" + "B".repeat(55) }

afterEach(() => jest.clearAllMocks())

test("merges the account and exposes the closed account", async () => {
  const outcome: AccountMergeResult = {
    hash: "merge",
    status: "success",
    closedAccount: "G" + "A".repeat(55),
  }
  mockMerge.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useAccountMerge)

  await expect(state.merge(options)).resolves.toEqual(outcome)
  expect(mockMerge).toHaveBeenCalledWith(expect.objectContaining({ network: "testnet" }), options)
  expect(state.closedAccount.value).toBe(outcome.closedAccount)
  expect(state.result.value).toEqual(outcome)
  harness.dispose()
})

test("keeps a normalized wallet failure observable", async () => {
  const failure = new StellarError("WALLET_REQUEST_REJECTED", "signature rejected")
  mockMerge.mockRejectedValue(failure)
  const harness = createHarness()
  const state = harness.run(useAccountMerge)

  await expect(state.merge(options)).rejects.toBe(failure)
  expect(state.error.value).toBe(failure)
  expect(state.closedAccount.value).toBeNull()
  harness.dispose()
})

test("rejects offline before invoking the action and reset clears the closed account", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useAccountMerge)
  await expect(state.merge(options)).rejects.toMatchObject({ code: "NETWORK_ERROR" })
  expect(mockMerge).not.toHaveBeenCalled()
  state.reset()
  expect(state.closedAccount.value).toBeNull()
  harness.dispose()
})
