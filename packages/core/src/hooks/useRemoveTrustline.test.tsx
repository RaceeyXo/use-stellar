import { renderHook, act } from "@testing-library/react"
import React from "react"
import { StellarProvider, useStellarContext } from "../context/StellarProvider"
import { useRemoveTrustline } from "./useRemoveTrustline"
import { onlineManager } from "../runtime/onlineManager"
import type { WalletState } from "../types"

const ADDRESS = "GB65ETJ2LKSZSZGI5U7P2HU55VRTWHBIPRRJUF5VJPOJERCKIOTBHTQD"
const ISSUER = "GA6IZM67VLAPHPCWJPACPRDZQESBEMY3YBNZ6DFT7E42V2NK64QZBUVF"
const ASSET = { code: "TEST", issuer: ISSUER }

const WALLET: WalletState = {
  connected: true,
  connecting: false,
  address: ADDRESS,
  network: "testnet",
  wallet: "freighter",
  error: null,
  walletNetwork: "testnet",
  walletName: "Freighter",
}

const mockSign = jest.fn()
const mockSubmit = jest.fn()
let mockBalances: unknown[] = []

jest.mock("../wallets", () => ({
  ...jest.requireActual("../wallets"),
  getWalletAdapter: () => ({ signTransaction: mockSign }),
}))

jest.mock("../utils", () => {
  const { Account: MockAccount } = jest.requireActual("@stellar/stellar-sdk")
  return {
    ...jest.requireActual("../utils"),
    getHorizonServer: () => ({
      loadAccount: async (address: string) =>
        Object.assign(new MockAccount(address, "123"), { balances: mockBalances }),
      fetchBaseFee: async () => 100,
      submitTransaction: mockSubmit,
    }),
    isBrowser: () => true,
  }
})

function Wrapper({ children }: { children: React.ReactNode }) {
  const { setWallet } = useStellarContext()
  React.useEffect(() => {
    setWallet(WALLET)
  }, [setWallet])
  return <>{children}</>
}

function TestProvider({ children }: { children: React.ReactNode }) {
  return (
    <StellarProvider network="testnet">
      <Wrapper>{children}</Wrapper>
    </StellarProvider>
  )
}

const emptyLine = {
  asset_type: "credit_alphanum4",
  asset_code: "TEST",
  asset_issuer: ISSUER,
  balance: "0.0000000",
  buying_liabilities: "0.0000000",
  selling_liabilities: "0.0000000",
}

describe("useRemoveTrustline", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockBalances = [emptyLine]
    mockSign.mockImplementation(async (xdr: string) => xdr)
    mockSubmit.mockResolvedValue({ hash: "tx_hash", successful: true })
  })
  afterEach(() => jest.restoreAllMocks())

  it("removes an empty trustline", async () => {
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await result.current.removeTrustline({ asset: ASSET })
    })

    expect(result.current.result).toEqual({ hash: "tx_hash", status: "success" })
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(result.current.phase).toBe("confirming")
  })

  it("records NO_TRUSTLINE without opening the wallet", async () => {
    mockBalances = []
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toMatchObject({
        code: "NO_TRUSTLINE",
      })
    })

    expect(result.current.error?.code).toBe("NO_TRUSTLINE")
    expect(mockSign).not.toHaveBeenCalled()
  })

  it("refuses a non-zero balance before signing", async () => {
    mockBalances = [{ ...emptyLine, balance: "1.5000000" }]
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toThrow(
        /still holds 1\.5000000 TEST/
      )
    })

    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(mockSign).not.toHaveBeenCalled()
  })

  it("records a rejected signature", async () => {
    mockSign.mockRejectedValue(new Error("User rejected"))
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toBeDefined()
    })

    expect(result.current.error?.code).toBe("WALLET_REQUEST_REJECTED")
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it("records a 504 as pending with the hash", async () => {
    mockSubmit.mockRejectedValue({ response: { status: 504 } })
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toMatchObject({
        code: "TX_TIMEOUT",
      })
    })

    expect(result.current.result?.status).toBe("pending")
    expect(result.current.result?.hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it("rejects offline without touching error state", async () => {
    jest.spyOn(onlineManager, "isOnline").mockReturnValue(false)
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toMatchObject({
        code: "NETWORK_ERROR",
      })
    })

    expect(result.current.error).toBeNull()
    expect(mockSign).not.toHaveBeenCalled()
  })

  it("rejects a wrong network without touching error state", async () => {
    function WrongNetwork({ children }: { children: React.ReactNode }) {
      const { setWallet } = useStellarContext()
      React.useEffect(() => {
        setWallet({ ...WALLET, walletNetwork: "futurenet" })
      }, [setWallet])
      return <>{children}</>
    }
    const { result } = renderHook(() => useRemoveTrustline(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <StellarProvider network="testnet">
          <WrongNetwork>{children}</WrongNetwork>
        </StellarProvider>
      ),
    })

    await act(async () => {
      await expect(result.current.removeTrustline({ asset: ASSET })).rejects.toMatchObject({
        code: "WRONG_NETWORK",
      })
    })

    expect(result.current.error).toBeNull()
  })

  it("reset() clears the result", async () => {
    const { result } = renderHook(() => useRemoveTrustline(), { wrapper: TestProvider })
    await act(async () => {
      await result.current.removeTrustline({ asset: ASSET })
    })
    act(() => result.current.reset())
    expect(result.current.result).toBeNull()
    expect(result.current.phase).toBe("idle")
  })
})
