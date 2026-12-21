import { QueryStore } from "../cache"
import { NETWORK_CONFIGS, type StellarNetwork, type WalletState, type WalletType } from "../types"
import { registerWalletAdapter, type WalletAdapter } from "../wallets"
import { assertWalletNetwork } from "../runtime/network"
import { sendPayment } from "./sendPayment"
import { addTrustline } from "./addTrustline"
import { pathPayment } from "./pathPayment"
import { invokeContract } from "./sorobanWrite"
import { createAccount } from "./createAccount"
import { createOffer, cancelOffer } from "./manageOffer"
import { authenticateSep10 } from "./sep10Auth"

// #551: one network check, and it compares the provider network with the
// network the wallet reports. `wallet.network` is set at connect time and is
// stale after the app switches networks, so it must not decide anything.

/** Testnet-only addresses. */
const ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const OTHER = "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGSNFHEYVXM3XOJMDS674JZ"
const CONTRACT = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const TYPE = "network-guard-test" as WalletType

const signTransaction = jest.fn()
registerWalletAdapter(
  {
    metadata: { type: TYPE, name: "Guard", supported: true },
    isAvailable: async () => true,
    connect: jest.fn(),
    getNetworkDetails: jest.fn(),
    signTransaction,
  } as unknown as WalletAdapter,
  { override: true }
)

/** The app switched to futurenet; the wallet is still on testnet. */
function switchedRuntime(network: StellarNetwork = "futurenet") {
  const wallet: WalletState = {
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet", // stale: recorded at connect time
    wallet: TYPE,
    walletName: "Guard",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: NETWORK_CONFIGS.testnet.networkPassphrase,
  }
  return {
    network,
    networkConfig: NETWORK_CONFIGS[network as "futurenet"],
    wallet,
    queryStore: new QueryStore(),
    transactionTimeout: 30,
  }
}

const usdc = { code: "USDC", issuer: OTHER }

const actions: [string, (runtime: ReturnType<typeof switchedRuntime>) => Promise<unknown>][] = [
  ["sendPayment", r => sendPayment(r, { to: OTHER, amount: "1", asset: "XLM" })],
  ["addTrustline", r => addTrustline(r, { asset: usdc })],
  [
    "pathPayment",
    r =>
      pathPayment(r, {
        mode: "strictSend",
        destination: OTHER,
        sendAsset: "XLM",
        sendAmount: "1",
        destAsset: usdc,
        destMin: "1",
        path: [],
      }),
  ],
  ["invokeContract", r => invokeContract(r, { contractId: CONTRACT, method: "hello" })],
  ["createAccount", r => createAccount(r, { destination: OTHER, startingBalance: "1" })],
  ["createOffer", r => createOffer(r, { selling: "XLM", buying: usdc, amount: "1", price: "1" })],
  ["cancelOffer", r => cancelOffer(r, "12345")],
  ["authenticateSep10", r => authenticateSep10(r, { homeDomain: "testanchor.stellar.org" })],
]

describe("assertWalletNetwork (#551)", () => {
  it("passes when the wallet reports the provider network", () => {
    expect(() => assertWalletNetwork("testnet", { walletNetwork: "testnet" })).not.toThrow()
  })

  it("passes when the wallet has not reported a network", () => {
    expect(() => assertWalletNetwork("testnet", { walletNetwork: null })).not.toThrow()
  })

  it("throws WRONG_NETWORK naming both networks", () => {
    expect(() => assertWalletNetwork("futurenet", { walletNetwork: "testnet" })).toThrow(
      expect.objectContaining({
        code: "WRONG_NETWORK",
        message: expect.stringMatching(/futurenet.*testnet/),
      })
    )
  })
})

describe("every write action uses the provider network (#551)", () => {
  beforeEach(() => signTransaction.mockClear())

  it.each(actions)("%s throws WRONG_NETWORK before signing", async (_name, run) => {
    await expect(run(switchedRuntime())).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(signTransaction).not.toHaveBeenCalled()
  })
})
