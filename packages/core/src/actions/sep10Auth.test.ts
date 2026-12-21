import { WebAuth } from "@stellar/stellar-sdk"
import { authenticateSep10 } from "./sep10Auth"
import { registerWalletAdapter, WalletAdapterError, type WalletAdapter } from "../wallets"
import { NETWORK_CONFIGS, type WalletType } from "../types"

// #548: the signing step turned every wallet failure into
// WALLET_REQUEST_REJECTED. Each adapter code now keeps its own mapping, and
// the original error stays in `raw`.

jest.mock("@stellar/stellar-sdk", () => ({
  ...jest.requireActual("@stellar/stellar-sdk"),
  WebAuth: { readChallengeTx: jest.fn() },
}))

/** Testnet-only address. */
const ADDRESS = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const TYPE = "sep10-sign-test" as WalletType

const signTransaction = jest.fn()
registerWalletAdapter(
  {
    metadata: { type: TYPE, name: "Sign test", supported: true },
    isAvailable: async () => true,
    connect: jest.fn(),
    getNetworkDetails: jest.fn(),
    signTransaction,
  } as unknown as WalletAdapter,
  { override: true }
)

const runtime = {
  network: "testnet" as const,
  networkConfig: NETWORK_CONFIGS.testnet,
  wallet: {
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet" as const,
    wallet: TYPE,
    walletName: "Sign test",
    error: null,
    walletNetwork: "testnet" as const,
    walletNetworkPassphrase: NETWORK_CONFIGS.testnet.networkPassphrase,
  },
}

const options = {
  homeDomain: "testanchor.stellar.org",
  anchor: {
    webAuthEndpoint: "https://testanchor.stellar.org/auth",
    signingKey: "GCSIGNINGKEY",
    homeDomain: "testanchor.stellar.org",
  } as never,
}

const fetchMock = jest.fn()
global.fetch = fetchMock as unknown as typeof fetch

beforeEach(() => {
  jest.clearAllMocks()
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ transaction: "challenge-xdr" }) })
  ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
    clientAccountID: ADDRESS,
    tx: { operations: [] },
  })
})

describe("wallet signing failures keep their meaning (#548)", () => {
  it.each([
    ["wallet_access_rejected", "WALLET_REQUEST_REJECTED"],
    ["wallet_unavailable", "WALLET_NOT_INSTALLED"],
    ["wallet_sign_failed", "SIGNING_FAILED"],
    ["wallet_network_mismatch", "WRONG_NETWORK"],
  ] as const)("%s becomes %s, with the original in raw", async (adapterCode, code) => {
    const original = new WalletAdapterError(adapterCode, `adapter said ${adapterCode}`)
    signTransaction.mockRejectedValueOnce(original)

    const error = await authenticateSep10(runtime, options).catch(e => e)

    expect(error.code).toBe(code)
    expect(error.raw).toBe(original)
    // The challenge was never submitted.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("does not call a locked device a user rejection", async () => {
    const original = new Error("Device is locked")
    signTransaction.mockRejectedValueOnce(original)

    const error = await authenticateSep10(runtime, options).catch(e => e)

    expect(error.code).not.toBe("WALLET_REQUEST_REJECTED")
    expect(error.raw).toBe(original)
  })
})
