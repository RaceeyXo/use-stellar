import {
  getNetworkDetails,
  isAllowed,
  isConnected,
  requestAccess,
  signAuthEntry,
  signMessage,
  signTransaction,
} from "@stellar/freighter-api"
import type { Keypair as SdkKeypair } from "@stellar/stellar-sdk"
import { freighterAdapter } from "./freighterAdapter"
import { messageHash, verifyMessage } from "../utils/verifyMessage"
import { NETWORK_PASSPHRASES } from "./constants"
import { describeWalletAdapter } from "./testing/conformance"

const watch = jest.fn()
const stop = jest.fn()

// The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock,
// which has no `hash` for SEP-53.
jest.mock("@stellar/stellar-sdk", () =>
  jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
)

jest.mock("@stellar/freighter-api", () => ({
  getNetworkDetails: jest.fn(),
  isAllowed: jest.fn(),
  isConnected: jest.fn(),
  requestAccess: jest.fn(),
  signMessage: jest.fn(),
  signTransaction: jest.fn(),
  signAuthEntry: jest.fn(),
  WatchWalletChanges: jest.fn().mockImplementation(() => ({ watch, stop })),
}))

const mockIsConnected = jest.mocked(isConnected)
const mockIsAllowed = jest.mocked(isAllowed)
const mockRequestAccess = jest.mocked(requestAccess)
const mockGetNetworkDetails = jest.mocked(getNetworkDetails)
const mockSignTransaction = jest.mocked(signTransaction)
const mockSignAuthEntry = jest.mocked(signAuthEntry)
const mockSignMessage = jest.mocked(signMessage)

let walletChangeListener:
  ((change: { address: string; network: string; networkPassphrase: string }) => void) | undefined

describeWalletAdapter("Freighter", () => freighterAdapter, {
  reset() {
    jest.clearAllMocks()
    walletChangeListener = undefined
    watch.mockImplementation(handler => {
      walletChangeListener = handler
      return {}
    })
  },
  arrangeAvailable() {
    mockIsConnected.mockResolvedValue({ isConnected: true })
  },
  arrangeConnect() {
    mockIsConnected.mockResolvedValue({ isConnected: true })
    mockIsAllowed.mockResolvedValue({ isAllowed: true })
    mockRequestAccess.mockResolvedValue({ address: "GABC" })
    mockGetNetworkDetails.mockResolvedValue({
      network: "TESTNET",
      networkUrl: "https://horizon-testnet.stellar.org",
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
    })
  },
  arrangeSign() {
    mockSignTransaction.mockResolvedValue({ signedTxXdr: "signed-xdr", signerAddress: "GABC" })
  },
  expected: {
    type: "freighter",
    name: "Freighter",
    network: "testnet",
    networkPassphrase: NETWORK_PASSPHRASES.testnet,
    address: "GABC",
    signedXdr: "signed-xdr",
  },
  unavailable: {
    code: "wallet_unavailable",
    arrangeAvailability() {
      mockIsConnected.mockResolvedValue({ isConnected: false })
    },
    arrange() {
      mockIsConnected.mockResolvedValue({ isConnected: false })
    },
  },
  accessRejected: {
    code: "wallet_access_rejected",
    arrange() {
      mockIsConnected.mockResolvedValue({ isConnected: true })
      mockRequestAccess.mockResolvedValue({ address: "", error: { message: "Rejected" } })
    },
  },
  signRejected: {
    code: "wallet_sign_failed",
    arrange() {
      mockSignTransaction.mockResolvedValue({
        signedTxXdr: "",
        signerAddress: "GABC",
        error: { message: "Rejected" },
      })
    },
  },
  expectedResolvedNetwork: {
    network: "testnet",
    networkPassphrase: NETWORK_PASSPHRASES.testnet,
  },
  expectedCanAutoConnect: true,
  subscription: {
    change: {
      address: "GCHANGED",
      network: "mainnet",
      networkPassphrase: NETWORK_PASSPHRASES.mainnet,
    },
    emit() {
      walletChangeListener?.({
        address: "GCHANGED",
        network: "PUBLIC",
        networkPassphrase: NETWORK_PASSPHRASES.mainnet,
      })
    },
    expectUnsubscribed() {
      expect(stop).toHaveBeenCalledTimes(1)
    },
  },
  messageSigning: {
    arrange() {
      mockSignMessage.mockResolvedValue({ signedMessage: "c2lnbmVk", signerAddress: "GABC" })
    },
    message: "Sign in to example.com",
    signature: "c2lnbmVk",
    rejected: {
      code: "wallet_sign_failed",
      arrange() {
        mockSignMessage.mockResolvedValue({
          signedMessage: null,
          signerAddress: "",
          error: { message: "User declined access" },
        } as never)
      },
    },
  },
  expectSignRequest(xdr, options) {
    expect(mockSignTransaction).toHaveBeenCalledWith(xdr, {
      address: options.address,
      networkPassphrase: options.networkPassphrase,
    })
  },
})

describe("freighterAdapter", () => {
  beforeEach(() => {
    jest.resetAllMocks()
  })

  it("connects with Freighter on the requested network", async () => {
    mockIsConnected.mockResolvedValue({ isConnected: true })
    mockRequestAccess.mockResolvedValue({ address: "GABC" })
    mockGetNetworkDetails.mockResolvedValue({
      network: "TESTNET",
      networkUrl: "https://horizon-testnet.stellar.org",
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
    })

    await expect(freighterAdapter.connect("testnet")).resolves.toEqual({
      address: "GABC",
      network: "testnet",
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
      wallet: "freighter",
    })
  })

  it("throws a typed error when Freighter is unavailable", async () => {
    mockIsConnected.mockResolvedValue({ isConnected: false })

    await expect(freighterAdapter.connect("testnet")).rejects.toMatchObject({
      code: "wallet_unavailable",
    })
  })

  it("reports the wallet network when it differs from the requested network", async () => {
    mockIsConnected.mockResolvedValue({ isConnected: true })
    mockRequestAccess.mockResolvedValue({ address: "GABC" })
    mockGetNetworkDetails.mockResolvedValue({
      network: "PUBLIC",
      networkUrl: "https://horizon.stellar.org",
      networkPassphrase: NETWORK_PASSPHRASES.mainnet,
    })

    await expect(freighterAdapter.connect("testnet")).resolves.toMatchObject({
      network: "mainnet",
      networkPassphrase: NETWORK_PASSPHRASES.mainnet,
    })
  })

  it("signs transactions through Freighter", async () => {
    mockSignTransaction.mockResolvedValue({ signedTxXdr: "signed-xdr", signerAddress: "GABC" })

    await expect(
      freighterAdapter.signTransaction("raw-xdr", {
        address: "GABC",
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })
    ).resolves.toBe("signed-xdr")
  })

  const authOptions = {
    address: "GABC",
    network: "testnet" as const,
    networkPassphrase: NETWORK_PASSPHRASES.testnet,
  }

  it("signs authorization entries through Freighter", async () => {
    mockSignAuthEntry.mockResolvedValue({ signedAuthEntry: "c2lnbmF0dXJl", signerAddress: "GABC" })

    await expect(freighterAdapter.signAuthEntry!("preimage-xdr", authOptions)).resolves.toBe(
      "c2lnbmF0dXJl"
    )
    expect(mockSignAuthEntry).toHaveBeenCalledWith("preimage-xdr", {
      address: "GABC",
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
    })
  })

  it("maps a refused or empty authorization entry signature to wallet_sign_failed", async () => {
    mockSignAuthEntry.mockResolvedValue({
      signedAuthEntry: null,
      signerAddress: "",
      error: { message: "Rejected", code: -4 },
    })
    await expect(
      freighterAdapter.signAuthEntry!("preimage-xdr", authOptions)
    ).rejects.toMatchObject({ code: "wallet_sign_failed", message: "Rejected" })

    mockSignAuthEntry.mockResolvedValue({ signedAuthEntry: null, signerAddress: "GABC" })
    await expect(
      freighterAdapter.signAuthEntry!("preimage-xdr", authOptions)
    ).rejects.toMatchObject({ code: "wallet_sign_failed" })
  })
})

describe("freighterAdapter — message signing", () => {
  const { Keypair } = jest.requireActual(
    "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
  ) as {
    Keypair: typeof SdkKeypair
  }
  // A fixed throwaway testnet seed, so the test is deterministic.
  const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 9))
  const address = signer.publicKey()
  const message = "example.com wants you to sign in.\nNonce: 7f3c9a"
  const options = {
    address,
    network: "testnet" as const,
    networkPassphrase: NETWORK_PASSPHRASES.testnet,
  }

  // What Freighter does: sign the SEP-53 hash with the account key.
  function freighterSigns(asBytes: boolean) {
    mockSignMessage.mockImplementation(async (text: string) => {
      const signature = signer.sign(Buffer.from(messageHash(text)))
      return {
        signedMessage: asBytes ? signature : Buffer.from(signature).toString("base64"),
        signerAddress: address,
      } as never
    })
  }

  beforeEach(() => {
    jest.resetAllMocks()
  })

  it("signs a message that verifyMessage accepts", async () => {
    freighterSigns(false)
    const signature = await freighterAdapter.signMessage!(message, options)

    expect(mockSignMessage).toHaveBeenCalledWith(message, {
      address,
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
    })
    expect(verifyMessage({ message, address, signature })).toBe(true)
  })

  it("returns base64 when an older Freighter returns raw bytes", async () => {
    freighterSigns(true)
    const signature = await freighterAdapter.signMessage!(message, options)

    expect(signature).toBe(
      Buffer.from(signer.sign(Buffer.from(messageHash(message)))).toString("base64")
    )
    expect(verifyMessage({ message, address, signature })).toBe(true)
  })

  it("refuses a signature from another account", async () => {
    mockSignMessage.mockResolvedValue({ signedMessage: "c2lnbmVk", signerAddress: "GOTHER" })
    await expect(freighterAdapter.signMessage!(message, options)).rejects.toMatchObject({
      code: "wallet_sign_failed",
    })
  })

  it("fails when Freighter returns no signature", async () => {
    mockSignMessage.mockResolvedValue({ signedMessage: null, signerAddress: address } as never)
    await expect(freighterAdapter.signMessage!(message, options)).rejects.toMatchObject({
      code: "wallet_sign_failed",
    })
  })
})

describe("freighterAdapter — missing optional peer", () => {
  it("surfaces wallet_unavailable naming the package when the SDK is not installed", async () => {
    jest.resetModules()
    jest.doMock("@stellar/freighter-api", () => {
      throw new Error("Cannot find module '@stellar/freighter-api'")
    })

    const { freighterAdapter: freshAdapter } = await import("./freighterAdapter")

    await expect(freshAdapter.connect("testnet")).rejects.toMatchObject({
      code: "wallet_unavailable",
    })
    await expect(freshAdapter.connect("testnet")).rejects.toThrow("@stellar/freighter-api")
  })

  it("isAvailable returns false instead of throwing when the SDK is not installed", async () => {
    jest.resetModules()
    jest.doMock("@stellar/freighter-api", () => {
      throw new Error("Cannot find module '@stellar/freighter-api'")
    })

    const { freighterAdapter: freshAdapter } = await import("./freighterAdapter")

    await expect(freshAdapter.isAvailable()).resolves.toBe(false)
  })
})

describe("freighterAdapter — isAvailable", () => {
  beforeEach(() => {
    jest.resetAllMocks()
  })

  it("returns false when the extension call rejects", async () => {
    mockIsConnected.mockRejectedValue(new Error("extension crashed"))
    await expect(freighterAdapter.isAvailable()).resolves.toBe(false)
  })

  it("returns true when the extension is connected", async () => {
    mockIsConnected.mockResolvedValue({ isConnected: true })
    await expect(freighterAdapter.isAvailable()).resolves.toBe(true)
  })
})

describe("freighterAdapter — native runtime", () => {
  let originalNavigator: unknown

  beforeEach(() => {
    originalNavigator = global.navigator
    Object.defineProperty(global, "navigator", {
      value: { product: "ReactNative" },
      writable: true,
    })
  })

  afterEach(() => {
    Object.defineProperty(global, "navigator", {
      value: originalNavigator,
      writable: true,
    })
  })

  it("isAvailable returns false", async () => {
    await expect(freighterAdapter.isAvailable()).resolves.toBe(false)
  })

  it("connect rejects with wallet_unavailable", async () => {
    await expect(freighterAdapter.connect("testnet")).rejects.toMatchObject({
      code: "wallet_unavailable",
      message: expect.stringContaining("native app"),
    })
  })
})

describe("freighterAdapter — failed import recovery", () => {
  const freighterApi = () => ({
    isConnected: jest.fn().mockResolvedValue({ isConnected: true }),
    requestAccess: jest.fn().mockResolvedValue({ address: "GABC" }),
    getNetworkDetails: jest.fn().mockResolvedValue({
      network: "TESTNET",
      networkUrl: "https://horizon-testnet.stellar.org",
      networkPassphrase: NETWORK_PASSPHRASES.testnet,
    }),
  })

  beforeEach(() => {
    jest.resetModules()
  })

  it("connects on a later call after the first import failed", async () => {
    let attempts = 0
    jest.doMock("@stellar/freighter-api", () => {
      attempts += 1
      if (attempts === 1) throw new Error("Failed to fetch dynamically imported module")
      return freighterApi()
    })

    const { freighterAdapter: freshAdapter } = await import("./freighterAdapter")

    await expect(freshAdapter.connect("testnet")).rejects.toMatchObject({
      code: "wallet_unavailable",
    })
    await expect(freshAdapter.connect("testnet")).resolves.toMatchObject({
      address: "GABC",
      network: "testnet",
    })
    expect(attempts).toBe(2)
  })

  it("shares one import between calls made at the same time", async () => {
    let attempts = 0
    jest.doMock("@stellar/freighter-api", () => {
      attempts += 1
      if (attempts === 1) throw new Error("Failed to fetch dynamically imported module")
      return freighterApi()
    })

    const { freighterAdapter: freshAdapter } = await import("./freighterAdapter")

    const results = await Promise.allSettled([
      freshAdapter.connect("testnet"),
      freshAdapter.connect("testnet"),
    ])

    expect(results.map(result => result.status)).toEqual(["rejected", "rejected"])
    expect(attempts).toBe(1)
  })
})
