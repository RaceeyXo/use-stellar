import {
  StellarError,
  type CreateClaimableBalanceOptions,
  type CreateClaimableBalanceResult,
} from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useCreateClaimableBalance } from "./useCreateClaimableBalance"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  createClaimableBalance: jest.fn(),
  isBrowser: jest.fn(() => true),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { createClaimableBalance, onlineManager } from "use-stellar/core"
const mockCreate = createClaimableBalance as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock
const options: CreateClaimableBalanceOptions = {
  asset: "XLM",
  amount: "10",
  claimants: [{ destination: "G" + "A".repeat(55) }],
}

afterEach(() => jest.clearAllMocks())

test("creates a claimable balance and keeps its balance id", async () => {
  const outcome: CreateClaimableBalanceResult = {
    hash: "claimable",
    balanceId: "balance-id",
    status: "success",
  }
  mockCreate.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useCreateClaimableBalance)

  await expect(state.createClaimableBalance(options)).resolves.toEqual(outcome)
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ network: "testnet" }), options)
  expect(state.result.value).toEqual(outcome)
  harness.dispose()
})

test("normalizes a rejected signature and clears loading", async () => {
  const failure = new StellarError("WALLET_REQUEST_REJECTED", "signature rejected")
  mockCreate.mockRejectedValue(failure)
  const harness = createHarness()
  const state = harness.run(useCreateClaimableBalance)

  await expect(state.createClaimableBalance(options)).rejects.toBe(failure)
  expect(state.error.value).toBe(failure)
  expect(state.loading.value).toBe(false)
  harness.dispose()
})

test("rejects offline without invoking the action", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useCreateClaimableBalance)
  await expect(state.createClaimableBalance(options)).rejects.toMatchObject({
    code: "NETWORK_ERROR",
  })
  expect(mockCreate).not.toHaveBeenCalled()
  harness.dispose()
})
