import { act, renderHook } from "@testing-library/react"
import type { Keypair as SdkKeypair } from "@stellar/stellar-sdk"
import type { WalletState } from "../types"
import { WalletAdapterError } from "../wallets/types"
import { messageHash, verifyMessage } from "../utils/verifyMessage"
import { useSignMessage } from "./useSignMessage"

// The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock,
// which has no `hash` for SEP-53.
jest.mock("@stellar/stellar-sdk", () =>
  jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
)
const { Keypair } = jest.requireActual(
  "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
) as {
  Keypair: typeof SdkKeypair
}

// A fixed throwaway testnet seed, so the test is deterministic.
const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 11))
const ADDRESS = signer.publicKey()
const PASSPHRASE = "Test SDF Network ; September 2015"
const MESSAGE = "example.com wants you to sign in.\nNonce: 5d1e"

let walletState: WalletState
let adapter: { metadata: { name: string }; signMessage?: jest.Mock }

jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: { network: "testnet", networkPassphrase: PASSPHRASE },
    wallet: walletState,
  }),
}))
jest.mock("../wallets", () => ({
  getWalletAdapter: () => adapter,
}))

beforeEach(() => {
  walletState = {
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
  }
  adapter = {
    metadata: { name: "Freighter" },
    signMessage: jest.fn(async (message: string) =>
      Buffer.from(signer.sign(Buffer.from(messageHash(message)))).toString("base64")
    ),
  }
})

describe("useSignMessage", () => {
  it("signs a message the connected address can be verified against", async () => {
    const { result } = renderHook(() => useSignMessage())

    let signed: Awaited<ReturnType<typeof result.current.signMessage>> = null
    await act(async () => {
      signed = await result.current.signMessage(MESSAGE)
    })

    expect(adapter.signMessage).toHaveBeenCalledWith(MESSAGE, {
      address: ADDRESS,
      network: "testnet",
      networkPassphrase: PASSPHRASE,
    })
    expect(signed).toEqual(result.current.result)
    expect(result.current.result).toMatchObject({ message: MESSAGE, address: ADDRESS })
    expect(verifyMessage(result.current.result!)).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it("gives WALLET_UNSUPPORTED when the wallet cannot sign messages", async () => {
    adapter = { metadata: { name: "Albedo" } }
    const { result } = renderHook(() => useSignMessage())

    await act(async () => {
      await expect(result.current.signMessage(MESSAGE)).resolves.toBeNull()
    })

    expect(result.current.error?.code).toBe("WALLET_UNSUPPORTED")
    expect(result.current.result).toBeNull()
  })

  it("gives WALLET_NOT_CONNECTED without a wallet", async () => {
    walletState = { ...walletState, connected: false, address: null }
    const { result } = renderHook(() => useSignMessage())

    await act(async () => {
      await result.current.signMessage(MESSAGE)
    })

    expect(result.current.error?.code).toBe("WALLET_NOT_CONNECTED")
    expect(adapter.signMessage).not.toHaveBeenCalled()
  })

  it("maps a rejected request", async () => {
    adapter.signMessage!.mockRejectedValue(
      new WalletAdapterError("wallet_access_rejected", "User declined access")
    )
    const { result } = renderHook(() => useSignMessage())

    await act(async () => {
      await result.current.signMessage(MESSAGE)
    })

    expect(result.current.error?.code).toBe("WALLET_REQUEST_REJECTED")
  })

  it("reset clears the result and the error", async () => {
    const { result } = renderHook(() => useSignMessage())
    await act(async () => {
      await result.current.signMessage(MESSAGE)
    })
    act(() => result.current.reset())

    expect(result.current.result).toBeNull()
    expect(result.current.error).toBeNull()
  })
})
