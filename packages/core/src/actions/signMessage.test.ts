import type { Keypair as SdkKeypair } from "@stellar/stellar-sdk"
import { signMessage } from "./signMessage"
import { messageHash, verifyMessage } from "../utils/verifyMessage"
import { WalletAdapterError } from "../wallets/types"
import type { WalletState } from "../types"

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

const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 11))
const ADDRESS = signer.publicKey()
const PASSPHRASE = "Test SDF Network ; September 2015"
const MESSAGE = "example.com wants you to sign in.\nNonce: 5d1e"

let walletState: WalletState
let adapter: { metadata: { name: string }; signMessage?: jest.Mock }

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
  } as unknown as WalletState
  adapter = {
    metadata: { name: "Freighter" },
    signMessage: jest.fn(async (message: string) =>
      Buffer.from(signer.sign(Buffer.from(messageHash(message)))).toString("base64")
    ),
  }
})

describe("signMessage action", () => {
  it("signs a message the connected address can be verified against", async () => {
    const signed = await signMessage({
      message: MESSAGE,
      wallet: walletState,
      network: "testnet",
      networkConfig: {
        network: "testnet",
        networkPassphrase: PASSPHRASE,
        horizonUrl: "https://horizon-testnet.stellar.org",
      },
    })

    expect(adapter.signMessage).toHaveBeenCalledWith(MESSAGE, {
      address: ADDRESS,
      network: "testnet",
      networkPassphrase: PASSPHRASE,
    })
    expect(signed).toMatchObject({ message: MESSAGE, address: ADDRESS })
    expect(verifyMessage(signed)).toBe(true)
  })

  it("gives WALLET_UNSUPPORTED when the wallet cannot sign messages", async () => {
    adapter = { metadata: { name: "Albedo" } }
    await expect(
      signMessage({
        message: MESSAGE,
        wallet: walletState,
        network: "testnet",
        networkConfig: {
          network: "testnet",
          networkPassphrase: PASSPHRASE,
          horizonUrl: "https://horizon-testnet.stellar.org",
        },
      })
    ).rejects.toMatchObject({ code: "WALLET_UNSUPPORTED" })
  })

  it("gives WALLET_NOT_CONNECTED without a wallet", async () => {
    walletState = { ...walletState, connected: false, address: null } as WalletState
    await expect(
      signMessage({
        message: MESSAGE,
        wallet: walletState,
        network: "testnet",
        networkConfig: {
          network: "testnet",
          networkPassphrase: PASSPHRASE,
          horizonUrl: "https://horizon-testnet.stellar.org",
        },
      })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
    expect(adapter.signMessage).not.toHaveBeenCalled()
  })

  it("maps a rejected request", async () => {
    adapter.signMessage!.mockRejectedValue(
      new WalletAdapterError("wallet_access_rejected", "User declined access")
    )
    await expect(
      signMessage({
        message: MESSAGE,
        wallet: walletState,
        network: "testnet",
        networkConfig: {
          network: "testnet",
          networkPassphrase: PASSPHRASE,
          horizonUrl: "https://horizon-testnet.stellar.org",
        },
      })
    ).rejects.toMatchObject({ code: "WALLET_REQUEST_REJECTED" })
  })
})
