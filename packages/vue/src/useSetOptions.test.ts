import { StellarError, type SetOptionsOptions, type TransactionResult } from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useSetOptions } from "./useSetOptions"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  setOptions: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { onlineManager, setOptions } from "use-stellar/core"
const mockSetOptions = setOptions as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock
const options: SetOptionsOptions = { homeDomain: "example.org", masterWeight: 1 }

afterEach(() => jest.clearAllMocks())

test("submits options and exposes loading/result state", async () => {
  const outcome: TransactionResult = { hash: "set-options", status: "success" }
  mockSetOptions.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useSetOptions)

  const pending = state.setOptions(options)
  expect(state.loading.value).toBe(true)
  await expect(pending).resolves.toEqual(outcome)
  expect(mockSetOptions).toHaveBeenCalledWith(
    expect.objectContaining({ network: "testnet", queryStore: harness.runtime.queryStore }),
    options
  )
  expect(state.result.value).toEqual(outcome)
  expect(state.loading.value).toBe(false)
  harness.dispose()
})

test("records a rejected wallet signature without throwing", async () => {
  const failure = new StellarError("WALLET_REQUEST_REJECTED", "signature rejected")
  mockSetOptions.mockRejectedValue(failure)
  const harness = createHarness()
  const state = harness.run(useSetOptions)

  await expect(state.setOptions(options)).resolves.toBeNull()
  expect(state.error.value).toBe(failure)
  harness.dispose()
})

test("does not call the action while offline and reset clears state", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useSetOptions)
  await expect(state.setOptions(options)).resolves.toBeNull()
  expect(state.error.value?.code).toBe("NETWORK_ERROR")
  expect(mockSetOptions).not.toHaveBeenCalled()
  state.reset()
  expect(state.error.value).toBeNull()
  expect(state.result.value).toBeNull()
  harness.dispose()
})
