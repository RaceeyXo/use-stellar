import { mockHorizonServer, TESTNET_ADDRESS_A } from "@stellar/stellar-sdk"
import { useClaimableBalance } from "../index"
import { renderHookWithStellar, waitFor } from "../test-utils"
import { assertNoDomGlobals } from "../test-utils/platform"

describe("useClaimableBalance on React Native", () => {
  it("returns mocked claimable balances", async () => {
    assertNoDomGlobals()
    // Horizon's request builder: limit/order/cursor chain, call() fetches a page.
    const request: Record<string, jest.Mock> = {
      limit: jest.fn(() => request),
      order: jest.fn(() => request),
      cursor: jest.fn(() => request),
      call: jest.fn().mockResolvedValue({
        records: [
          {
            id: "claimable-1",
            paging_token: "1",
            asset: "native",
            amount: "10.0000000",
            claimants: [{ destination: TESTNET_ADDRESS_A, predicate: { unconditional: true } }],
          },
        ],
      }),
    }
    mockHorizonServer.claimableBalances.mockReturnValue({ claimant: () => request })

    const { result, unmount } = await renderHookWithStellar(() =>
      useClaimableBalance({ address: TESTNET_ADDRESS_A })
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(result.current.balances).toHaveLength(1)
    expect(result.current.balances[0]?.id).toBe("claimable-1")
    expect(result.current.hasNext).toBe(false)
    // One extra record is requested to tell whether another page exists.
    expect(request.limit).toHaveBeenCalledWith(11)
    await unmount()
  })
})
