import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  useSendPayment,
  useAddTrustline,
  usePathPayment,
} from "../actions.svelte.js"

const TESTNET_DESTINATION =
  "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"

const mockSendPayment = vi.fn()
const mockAddTrustline = vi.fn()
const mockPathPayment = vi.fn()

vi.mock("use-stellar/core", () => ({
  sendPayment: (...args: unknown[]) => mockSendPayment(...args),
  addTrustline: (...args: unknown[]) => mockAddTrustline(...args),
  pathPayment: (...args: unknown[]) => mockPathPayment(...args),
}))

describe("Svelte transaction write actions (testnet)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("transitions to success and invalidates account queries on submit", async () => {
    const invalidateAccountQueries = vi.fn()
    mockSendPayment.mockResolvedValueOnce({ hash: "testnet-tx-hash-1" })

    const action = useSendPayment(() => ({
      network: "testnet",
      transactionTimeout: 45,
      invalidateAccountQueries,
    }))

    const result = await action.execute({
      destination: TESTNET_DESTINATION,
      amount: "10",
    } as never)

    expect(result).toEqual({ hash: "testnet-tx-hash-1" })
    expect(action.status).toBe("success")
    expect(action.data).toEqual({ hash: "testnet-tx-hash-1" })
    expect(action.error).toBeNull()
    expect(invalidateAccountQueries).toHaveBeenCalledTimes(1)
    expect(mockSendPayment).toHaveBeenCalledWith(
      expect.objectContaining({ network: "testnet", timeout: 45 }),
    )
  })

  it("transitions to error on wallet rejection", async () => {
    const invalidateAccountQueries = vi.fn()
    mockAddTrustline.mockRejectedValueOnce({
      code: "WALLET_REQUEST_REJECTED",
      message: "User declined signature",
    })

    const action = useAddTrustline(() => ({
      network: "testnet",
      invalidateAccountQueries,
    }))

    await action.execute({ assetCode: "USDC", assetIssuer: TESTNET_DESTINATION } as never)

    expect(action.status).toBe("error")
    expect(action.error?.code).toBe("WALLET_REQUEST_REJECTED")
    expect(invalidateAccountQueries).not.toHaveBeenCalled()
  })

  it("transitions to pending on TX_TIMEOUT", async () => {
    mockPathPayment.mockRejectedValueOnce({
      code: "TX_TIMEOUT",
      message: "Transaction timed out waiting for confirmation",
    })

    const action = usePathPayment(() => ({ network: "testnet" }))

    await action.execute({ destination: TESTNET_DESTINATION } as never)

    expect(action.status).toBe("pending")
    expect(action.isPending).toBe(true)
    expect(action.error?.code).toBe("TX_TIMEOUT")
  })

  it("transitions to error on submission failure and supports reset()", async () => {
    mockSendPayment.mockRejectedValueOnce(new Error("op_underfunded"))

    const action = useSendPayment(() => ({ network: "testnet" }))
    await action.execute({ destination: TESTNET_DESTINATION, amount: "999999" } as never)

    expect(action.status).toBe("error")
    expect(action.error?.message).toBe("op_underfunded")

    action.reset()
    expect(action.status).toBe("idle")
    expect(action.data).toBeNull()
    expect(action.error).toBeNull()
  })

  it("prevents stale calls from overwriting newer state via operation id", async () => {
    let resolveFirst!: (v: unknown) => void
    let resolveSecond!: (v: unknown) => void

    mockSendPayment
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)))

    const action = useSendPayment(() => ({ network: "testnet" }))

    const first = action.execute({ destination: TESTNET_DESTINATION, amount: "1" } as never)
    const second = action.execute({ destination: TESTNET_DESTINATION, amount: "2" } as never)

    resolveSecond({ hash: "second-hash" })
    await second

    resolveFirst({ hash: "first-stale-hash" })
    await first

    expect(action.status).toBe("success")
    expect(action.data).toEqual({ hash: "second-hash" })
  })
})
