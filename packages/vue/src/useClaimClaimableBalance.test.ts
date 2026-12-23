import { StellarError, type TransactionResult } from "use-stellar/core"
import { createStellarTestHarness as createHarness } from "./test-utils"
import { useClaimClaimableBalance } from "./useClaimClaimableBalance"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  claimClaimableBalance: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

import { claimClaimableBalance, onlineManager } from "use-stellar/core"
const mockClaim = claimClaimableBalance as jest.Mock
const mockOnline = onlineManager.isOnline as jest.Mock
const options = { balanceId: "a".repeat(72) }

afterEach(() => jest.clearAllMocks())

test("claims one balance and records the successful result", async () => {
  const outcome: TransactionResult = { hash: "claim", status: "success" }
  mockClaim.mockResolvedValue(outcome)
  const harness = createHarness()
  const state = harness.run(useClaimClaimableBalance)

  await expect(state.claim(options)).resolves.toEqual(outcome)
  expect(mockClaim).toHaveBeenCalledWith(expect.objectContaining({ network: "testnet" }), options)
  expect(state.result.value).toEqual(outcome)
  harness.dispose()
})

test("returns null and records a failed submission result", async () => {
  const failure = Object.assign(new StellarError("TRANSACTION_FAILED", "failed", { hash: "bad" }), {
    isSubmissionFailure: true,
  })
  mockClaim.mockRejectedValue(failure)
  const harness = createHarness()
  const state = harness.run(useClaimClaimableBalance)

  await expect(state.claim(options)).resolves.toBeNull()
  expect(state.result.value).toEqual({ hash: "bad", status: "failed" })
  expect(state.error.value).toBe(failure)
  harness.dispose()
})

test("rejects offline before invoking the action", async () => {
  mockOnline.mockReturnValue(false)
  const harness = createHarness()
  const state = harness.run(useClaimClaimableBalance)
  await expect(state.claim(options)).resolves.toBeNull()
  expect(state.error.value?.code).toBe("NETWORK_ERROR")
  expect(mockClaim).not.toHaveBeenCalled()
  harness.dispose()
})
