import {
  Horizon,
  Keypair,
  Networks,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk"
import { registerWalletAdapter } from "../../wallets"
import type { WalletAdapter, WalletConnection } from "../../wallets/types"
import { NETWORK_CONFIGS, type NetworkConfig, type WalletState } from "../../types"
import type { InvalidatableStore } from "../../cache/invalidation"
import { sendPayment } from "../../actions/sendPayment"

/** Testnet only: every integration test in this folder talks to this config. */
export const TESTNET: NetworkConfig = NETWORK_CONFIGS.testnet

/** Wallet type registered for the throwaway keypairs created during a run. */
export const TEST_WALLET_TYPE = "testnet-keypair"

/** Raised when Friendbot cannot fund an account, so the failure names the outage. */
export class FriendbotOutageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "FriendbotOutageError"
  }
}

// Actions only allow signing in a browser or React Native. The integration
// suite runs in Node, so provide the minimal browser marker they check.
if (typeof window === "undefined") {
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true })
}

const keypairs = new Map<string, Keypair>()
let adapterRegistered = false

function ensureAdapterRegistered(): void {
  if (adapterRegistered) return
  const adapter: WalletAdapter = {
    metadata: {
      type: TEST_WALLET_TYPE,
      name: "Testnet Keypair",
      supported: true,
      platforms: ["web"],
    },
    isAvailable: async () => true,
    connect: async () => {
      const address = keypairs.keys().next().value
      if (!address) throw new Error("No test keypair registered")
      const connection: WalletConnection = {
        address,
        wallet: TEST_WALLET_TYPE,
        network: "testnet",
        networkPassphrase: Networks.TESTNET,
      }
      return connection
    },
    getNetworkDetails: async () => ({
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
    }),
    signTransaction: async (xdr, options) => {
      if (options.network !== "testnet" || options.networkPassphrase !== Networks.TESTNET) {
        throw new Error("Test wallet refuses to sign outside testnet")
      }
      const keypair = keypairs.get(options.address)
      if (!keypair) throw new Error(`No test keypair registered for ${options.address}`)
      const transaction = TransactionBuilder.fromXDR(xdr, options.networkPassphrase) as Transaction
      transaction.sign(keypair)
      return transaction.toXDR()
    },
  }
  registerWalletAdapter(adapter, { override: true })
  adapterRegistered = true
}

/** Makes a throwaway keypair available to the test wallet adapter. */
export function registerKeypair(keypair: Keypair): void {
  keypairs.set(keypair.publicKey(), keypair)
  ensureAdapterRegistered()
}

/**
 * Funds a newly generated testnet account through Friendbot. A failure after
 * retries is thrown as {@link FriendbotOutageError} rather than left to fail
 * later as a balance or account assertion.
 */
export async function fundWithFriendbot(
  publicKey: string,
  retries = 3,
  delayMs = 2000
): Promise<void> {
  const endpoint = TESTNET.friendbotUrl!
  let lastFailure = "unknown error"
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(`${endpoint}?addr=${encodeURIComponent(publicKey)}`)
      if (response.ok) return
      const body = await response.text().catch(() => "")
      lastFailure = `HTTP ${response.status}${body ? `: ${body.slice(0, 300)}` : ""}`
    } catch (err) {
      lastFailure = err instanceof Error ? err.message : String(err)
    }
    if (attempt < retries) {
      console.warn(
        `Friendbot request for ${publicKey} failed (${lastFailure}); retrying in ${delayMs}ms...`
      )
      await new Promise(resolve => setTimeout(resolve, delayMs))
      delayMs *= 2
    }
  }
  throw new FriendbotOutageError(
    `Friendbot outage: could not fund ${publicKey} after ${retries} attempt(s): ${lastFailure}`
  )
}

/** Creates a fresh keypair and funds it on testnet through Friendbot. */
export async function createFundedAccount(): Promise<Keypair> {
  const keypair = Keypair.random()
  registerKeypair(keypair)
  await fundWithFriendbot(keypair.publicKey())
  return keypair
}

/** Wallet state connected to the testnet keypair adapter. */
export function testWallet(keypair: Keypair): WalletState {
  registerKeypair(keypair)
  return {
    connected: true,
    connecting: false,
    address: keypair.publicKey(),
    network: "testnet",
    wallet: TEST_WALLET_TYPE,
    error: null,
    walletNetwork: "testnet",
    walletName: "Testnet Keypair",
    walletNetworkPassphrase: Networks.TESTNET,
  }
}

/** Runtime object accepted by the framework-neutral write actions. */
export function testRuntime(keypair: Keypair) {
  const queryStore: InvalidatableStore = { invalidate: () => undefined }
  return {
    network: "testnet" as const,
    networkConfig: TESTNET,
    wallet: testWallet(keypair),
    queryStore,
  }
}

/** Issues a test asset from its issuer to a funded account that already trusts it. */
export async function issueAsset(
  issuer: Keypair,
  destination: string,
  code: string,
  amount: string
): Promise<string> {
  const result = await sendPayment(testRuntime(issuer), {
    to: destination,
    asset: { code, issuer: issuer.publicKey() },
    amount,
  })
  return result.hash
}

/** Horizon server for testnet. */
export function testnetServer(): Horizon.Server {
  return new Horizon.Server(TESTNET.horizonUrl)
}
