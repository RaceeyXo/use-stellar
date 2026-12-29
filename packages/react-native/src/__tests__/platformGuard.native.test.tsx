import {
  mockAccountData,
  mockHorizonServer,
  mockSubmitResponse,
  TESTNET_ADDRESS_B,
} from "@stellar/stellar-sdk"
import { useAccountMerge, useCreateAccount, useCreateClaimableBalance, useWallet } from "../index"
import {
  act,
  registerMockWalletConnectAdapter,
  renderHookWithStellar,
  waitFor,
  type MockWalletConnectAdapterHandle,
} from "../test-utils"
import { assertNoDomGlobals } from "../test-utils/platform"

// #735: these three hooks rejected every call with "SSR not supported" because
// they gated on isBrowser(), which is false on React Native. Each test connects
// a native wallet and drives the hook through signing and submission.
describe("write hooks that used to gate on isBrowser(), on React Native", () => {
  let wc: MockWalletConnectAdapterHandle

  beforeEach(() => {
    mockHorizonServer.reset()
    mockHorizonServer.loadAccount.mockResolvedValue(mockAccountData)
    wc = registerMockWalletConnectAdapter()
  })

  async function connected<T>(hook: () => T) {
    const rendered = await renderHookWithStellar(() => ({ wallet: useWallet(), hook: hook() }))
    await act(async () => {
      await rendered.result.current.wallet.connect("walletconnect")
    })
    await waitFor(() => expect(rendered.result.current.wallet.connected).toBe(true))
    return rendered
  }

  it("useCreateClaimableBalance signs and submits", async () => {
    assertNoDomGlobals()
    const rendered = await connected(() => useCreateClaimableBalance())
    await act(async () => {
      await rendered.result.current.hook.createClaimableBalance({
        asset: "XLM",
        amount: "5",
        claimants: [{ destination: TESTNET_ADDRESS_B }],
      })
    })
    expect(rendered.result.current.hook.error).toBeNull()
    expect(rendered.result.current.hook.result).toMatchObject({ hash: mockSubmitResponse.hash })
    expect(wc.signedXdrs).toHaveLength(1)
    expect(mockHorizonServer.submitTransaction).toHaveBeenCalledTimes(1)
    await rendered.unmount()
  })

  it("useCreateAccount signs and submits", async () => {
    const rendered = await connected(() => useCreateAccount())
    // The destination must not exist yet; the source does.
    mockHorizonServer.loadAccount.mockImplementation(async (id: string) => {
      if (id === TESTNET_ADDRESS_B)
        throw Object.assign(new Error("Not Found"), { response: { status: 404 } })
      return mockAccountData
    })
    // Base reserve comes from the latest ledger: 0.5 XLM, so 2 XLM minimum.
    const ledgerCall = jest
      .fn()
      .mockResolvedValue({ records: [{ base_reserve_in_stroops: 5_000_000 }] })
    const ledgerBuilder = {
      order: () => ledgerBuilder,
      limit: () => ledgerBuilder,
      call: ledgerCall,
    }
    Object.assign(mockHorizonServer, { ledgers: jest.fn(() => ledgerBuilder) })
    await act(async () => {
      await rendered.result.current.hook.createAccount({
        destination: TESTNET_ADDRESS_B,
        startingBalance: "5",
      })
    })
    expect(rendered.result.current.hook.error).toBeNull()
    expect(wc.signedXdrs).toHaveLength(1)
    expect(mockHorizonServer.submitTransaction).toHaveBeenCalledTimes(1)
    await rendered.unmount()
  })

  it("useAccountMerge signs and submits", async () => {
    const rendered = await connected(() => useAccountMerge())
    // A mergeable account: XLM only, the master key as the only signer.
    mockHorizonServer.loadAccount.mockImplementation(async (id: string) => ({
      ...mockAccountData,
      account_id: id,
      balances: [{ asset_type: "native", balance: "100.0000000" }],
      signers: [{ key: id, weight: 1 }],
      data_attr: {},
      num_sponsoring: 0,
    }))
    await act(async () => {
      await rendered.result.current.hook.merge({ destination: TESTNET_ADDRESS_B })
    })
    expect(rendered.result.current.hook.error).toBeNull()
    expect(wc.signedXdrs).toHaveLength(1)
    expect(mockHorizonServer.submitTransaction).toHaveBeenCalledTimes(1)
    await rendered.unmount()
  })
})
