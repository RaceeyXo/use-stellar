import { act, renderHook } from "@testing-library/react"
import { StellarError } from "../errors"
import { useClaimClaimableBalance } from "./useClaimClaimableBalance"

const claimClaimableBalance = jest.fn()

jest.mock("../actions/claimClaimableBalance", () => ({
  claimClaimableBalance: (...args: unknown[]) => claimClaimableBalance(...args),
  isClaimSubmissionFailure: (error: unknown) =>
    Boolean((error as { isSubmissionFailure?: boolean } | null)?.isSubmissionFailure),
}))
jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
    wallet: { connected: true, address: "GABC", wallet: "freighter", walletNetwork: "testnet" },
    queryStore: { invalidate: jest.fn() },
  }),
}))

const ID = "00000000" + "a".repeat(64)

beforeEach(() => {
  claimClaimableBalance.mockReset()
})

describe("useClaimClaimableBalance", () => {
  it.each([
    ["one balance", ID],
    ["several balances", [ID, "00000000" + "b".repeat(64)]],
  ])("claims %s and records the result", async (_name, balanceId) => {
    claimClaimableBalance.mockResolvedValue({ hash: "abc", status: "success" })
    const { result } = renderHook(() => useClaimClaimableBalance())

    await act(async () => {
      await expect(result.current.claim({ balanceId })).resolves.toEqual({
        hash: "abc",
        status: "success",
      })
    })

    expect(claimClaimableBalance).toHaveBeenCalledWith(
      expect.objectContaining({ network: "testnet" }),
      { balanceId }
    )
    expect(result.current.result).toEqual({ hash: "abc", status: "success" })
  })

  it.each(["NO_TRUSTLINE", "WRONG_NETWORK", "NETWORK_ERROR", "WALLET_REQUEST_REJECTED"] as const)(
    "surfaces %s with no result",
    async code => {
      claimClaimableBalance.mockRejectedValue(new StellarError(code))
      const { result } = renderHook(() => useClaimClaimableBalance())

      await act(async () => {
        await expect(result.current.claim({ balanceId: ID })).resolves.toBeNull()
      })

      expect(result.current.error?.code).toBe(code)
      expect(result.current.result).toBeNull()
    }
  )

  it("a 504 records the hash as a pending result", async () => {
    claimClaimableBalance.mockRejectedValue(
      new StellarError("TX_TIMEOUT", undefined, { hash: "timeout-hash" })
    )
    const { result } = renderHook(() => useClaimClaimableBalance())

    await act(async () => {
      await result.current.claim({ balanceId: ID })
    })

    expect(result.current.result).toEqual({ hash: "timeout-hash", status: "pending" })
  })
})
