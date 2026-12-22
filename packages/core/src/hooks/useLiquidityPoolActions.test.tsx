import { act, renderHook } from "@testing-library/react"
import { StellarError } from "../errors"
import { useLiquidityPoolActions } from "./useLiquidityPoolActions"

const depositLiquidity = jest.fn()
const withdrawLiquidity = jest.fn()

jest.mock("../actions/liquidityPool", () => ({
  depositLiquidity: (...args: unknown[]) => depositLiquidity(...args),
  withdrawLiquidity: (...args: unknown[]) => withdrawLiquidity(...args),
  isLiquidityPoolSubmissionFailure: (error: unknown) =>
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

const POOL = "a".repeat(64)
const DEPOSIT = {
  poolId: POOL,
  maxAmountA: "1",
  maxAmountB: "1",
  minPrice: "0.5",
  maxPrice: "2",
}
const WITHDRAW = { poolId: POOL, amount: "1", minAmountA: "0", minAmountB: "0" }

beforeEach(() => {
  depositLiquidity.mockReset()
  withdrawLiquidity.mockReset()
})

describe("useLiquidityPoolActions", () => {
  it.each([
    [
      "deposit",
      () => depositLiquidity,
      (h: ReturnType<typeof useLiquidityPoolActions>) => h.deposit(DEPOSIT),
    ],
    [
      "withdraw",
      () => withdrawLiquidity,
      (h: ReturnType<typeof useLiquidityPoolActions>) => h.withdraw(WITHDRAW),
    ],
  ])("a 504 on %s records the hash as a pending result", async (_name, action, run) => {
    action().mockRejectedValue(new StellarError("TX_TIMEOUT", undefined, { hash: "timeout-hash" }))
    const { result } = renderHook(() => useLiquidityPoolActions())

    await act(async () => {
      await expect(run(result.current)).resolves.toBeNull()
    })

    expect(result.current.error?.code).toBe("TX_TIMEOUT")
    expect(result.current.error?.hash).toBe("timeout-hash")
    expect(result.current.result).toEqual({ hash: "timeout-hash", status: "pending" })
  })

  it("a network mismatch leaves no result to poll", async () => {
    depositLiquidity.mockRejectedValue(new StellarError("WRONG_NETWORK"))
    const { result } = renderHook(() => useLiquidityPoolActions())

    await act(async () => {
      await result.current.deposit(DEPOSIT)
    })

    expect(result.current.error?.code).toBe("WRONG_NETWORK")
    expect(result.current.result).toBeNull()
  })
})
