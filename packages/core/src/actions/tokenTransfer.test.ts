/**
 * Tests for the framework-neutral SEP-41 token write actions in {@link ./tokenTransfer}.
 *
 * The SDK, wallet adapter and Horizon server are mocked. Each test builds a
 * runtime and drives `transfer` / `approve` through simulation, signing and
 * submission, mirroring `hooks/useAddTrustline.test.tsx`.
 */

import { getWalletAdapter } from "../wallets"
import { tokenBalanceKey } from "../queries/token"
import { transfer, approve, TokenTransferRuntime } from "./tokenTransfer"

const CONTRACT_ID = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM"
const TEST_ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015"

// ── SDK mock ─────────────────────────────────────────────────────────────────

const mockScArgs: unknown[] = []
let lastContractMethod: string | null = null

const mockTx = {
  toXDR: () => "mock_tx_xdr",
  hash: () => Buffer.alloc(32, 1),
}
const mockAssembledTx = {
  toXDR: () => "mock_assembled_xdr",
  build: () => mockTx,
}
const mockSignedTx = { toXDR: () => "mock_signed_xdr" }

// Calls made to the simulated RPC server.
let simulateTx: unknown = null
let lastSentTx: unknown = null
let getTransactionCalls: string[] = []

jest.mock("@stellar/stellar-sdk", () => {
  class MockScVal {
    constructor(public readonly type: string, public readonly value: unknown) {}
    toXDR() {
      return `${this.type}:${String(this.value)}`
    }
    switch() {
      return { name: this.type }
    }
  }
  const mockXdr = {
    ScVal: Object.assign(MockScVal, {
      scvI128: (value: bigint) => new MockScVal("scvI128", value),
      scvAddress: (value: string) => new MockScVal("scvAddress", value),
    }),
  }
  class MockContract {
    constructor(public readonly contractId: string) {}
    call(method: string, ...args: unknown[]) {
      lastContractMethod = method
      mockScArgs.push(...args)
      return { method, args }
    }
  }
  class MockAccount {
    constructor(public readonly accountId: string, public readonly sequence: string) {}
    sequenceNumber() {
      return this.sequence
    }
    accountId() {
      return this.accountId
    }
    incrementSequenceNumber() {}
  }
  class MockTransactionBuilder {
    private source: string
    constructor(account: MockAccount) {
      this.source = account.accountId
    }
    addOperation() {
      return this
    }
    setTimeout() {
      return this
    }
    build() {
      return mockTx
    }
    static fromXDR() {
      return mockSignedTx
    }
  }
  class MockServer {
    async simulateTransaction(tx: unknown) {
      simulateTx = tx
      return { result: { retval: { type: "scvI128", value: true } }, cost: {}, latestLedger: 1 }
    }
    async sendTransaction(tx: unknown) {
      lastSentTx = tx
      return { hash: "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890", errorResult: null }
    }
    async getTransaction(hash: string) {
      getTransactionCalls.push(hash)
      return { status: "SUCCESS" }
    }
  }

  return {
    xdr: mockXdr,
    Contract: MockContract,
    Account: MockAccount,
    TransactionBuilder: MockTransactionBuilder,
    BASE_FEE: "100",
    Address: class {
      constructor(public readonly address: string) {}
      toScVal() {
        return new MockScVal("scvAddress", this.address)
      }
    },
    SorobanRpc: {
      Server: MockServer,
      Api: {
        isSimulationError: (r: unknown) =>
          typeof r === "object" && r !== null && "error" in r && !("result" in r),
        isSimulationSuccess: (r: unknown) =>
          typeof r === "object" && r !== null && "result" in r && !("error" in r),
        GetTransactionStatus: { NOT_FOUND: "NOT_FOUND", SUCCESS: "SUCCESS", FAILED: "FAILED" },
      },
      assembleTransaction: () => mockAssembledTx,
    },
  }
})

// ── Adapters / utils mocks ────────────────────────────────────────────────────

const mockSignTransaction = jest.fn()
const mockLoadAccount = jest.fn()
const mockInvalidate = jest.fn()

jest.mock("../wallets", () => ({
  ...jest.requireActual("../wallets"),
  getWalletAdapter: () => ({ signTransaction: mockSignTransaction }),
}))

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: () => ({ loadAccount: mockLoadAccount }),
  canSignTransactions: () => true,
  isBrowser: () => true,
  DEFAULT_TRANSACTION_TIMEOUT: 30,
}))

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildRuntime(overrides: Partial<TokenTransferRuntime> = {}): TokenTransferRuntime {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: TESTNET_PASSPHRASE,
    },
    wallet: {
      connected: true,
      connecting: false,
      address: TEST_ADDRESS,
      network: "testnet",
      wallet: "freighter",
      error: null,
      walletNetwork: "testnet",
      walletName: "Freighter",
    },
    queryStore: { invalidate: mockInvalidate },
    transactionTimeout: 30,
    ...overrides,
  }
}

function givenLoadAccount(sequence = "100") {
  mockLoadAccount.mockResolvedValue({
    id: TEST_ADDRESS,
    sequenceNumber: () => sequence,
    accountId: () => TEST_ADDRESS,
    incrementSequenceNumber: () => {},
  })
}

const AMOUNT = BigInt("1234567")

beforeEach(() => {
  jest.clearAllMocks()
  mockScArgs.length = 0
  lastContractMethod = null
  simulateTx = null
  lastSentTx = null
  getTransactionCalls = []
  givenLoadAccount()
  mockSignTransaction.mockResolvedValue("signed_xdr")
})

describe("transfer", () => {
  it("simulates, signs, submits and polls a transfer invocation", async () => {
    const runtime = buildRuntime()

    const result = await transfer(runtime, {
      contractId: CONTRACT_ID,
      from: TEST_ADDRESS,
      to: "GCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZ",
      amount: AMOUNT,
    })

    expect(result.hash).toBe("abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890")
    expect(lastContractMethod).toBe("transfer")
    expect(mockScArgs).toHaveLength(3)
    expect(mockSignTransaction).toHaveBeenCalledTimes(1)
    expect(getTransactionCalls).toContain("abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890")
    // Balance cache for the sender is invalidated so the balance refreshes.
    expect(mockInvalidate).toHaveBeenCalledWith(
      tokenBalanceKey(
        "https://soroban-testnet.stellar.org",
        "testnet",
        CONTRACT_ID,
        TEST_ADDRESS
      )
    )
  })

  it("throws WALLET_NOT_CONNECTED when no wallet is connected", async () => {
    const runtime = buildRuntime({ wallet: { ...buildRuntime().wallet, connected: false, address: null } })

    await expect(
      transfer(runtime, { contractId: CONTRACT_ID, from: TEST_ADDRESS, to: TEST_ADDRESS, amount: AMOUNT })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })
})

describe("approve", () => {
  it("simulates, signs, submits and polls an approve invocation", async () => {
    const runtime = buildRuntime()

    const result = await approve(runtime, {
      contractId: CONTRACT_ID,
      from: TEST_ADDRESS,
      spender: "GCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZ",
      amount: AMOUNT,
    })

    expect(result.hash).toBeDefined()
    expect(lastContractMethod).toBe("approve")
    expect(mockSignTransaction).toHaveBeenCalledTimes(1)
    expect(mockInvalidate).toHaveBeenCalledTimes(1)
  })

  it("throws WALLET_NOT_CONNECTED when no wallet is connected", async () => {
    const runtime = buildRuntime({ wallet: { ...buildRuntime().wallet, connected: false, address: null } })

    await expect(
      approve(runtime, { contractId: CONTRACT_ID, from: TEST_ADDRESS, spender: TEST_ADDRESS, amount: AMOUNT })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })
})
