import type { WalletState } from "../types"
import type { LiquidityPoolRuntime } from "./liquidityPool"

const source = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"
let operations: { type: string; params: Record<string, unknown> }[] = []
let submitResponse: Record<string, unknown> = {}
let submitError: unknown = null
let browser = true
let canSign = true
let accountBalances: { asset_type?: string; liquidity_pool_id?: string; balance?: string }[] = []

jest.mock("@stellar/stellar-sdk", () => {
  class MockTransactionBuilder {
    addOperation() {
      return this
    }
    setTimeout() {
      return this
    }
    build() {
      return { toXDR: () => "unsigned-xdr", hash: () => ({ toString: () => "feedface" }) }
    }
    static fromXDR(xdr: string) {
      return { xdr }
    }
  }
  return {
    // The real SDK, by file path, for the pool share asset and pool id.
    ...jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/index.js"),
    TransactionBuilder: MockTransactionBuilder,
    BASE_FEE: "100",
    Networks: { TESTNET: "Test SDF Network ; September 2015" },
    Operation: {
      liquidityPoolDeposit: (params: Record<string, unknown>) => {
        operations.push({ type: "deposit", params })
        return params
      },
      liquidityPoolWithdraw: (params: Record<string, unknown>) => {
        operations.push({ type: "withdraw", params })
        return params
      },
    },
  }
})

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  isBrowser: () => browser,
  canSignTransactions: () => canSign,
  getHorizonServer: () => ({
    fetchBaseFee: async () => 100,
    loadAccount: async () => ({ accountId: () => source, balances: accountBalances }),
    submitTransaction: async () => {
      if (submitError) throw submitError
      return submitResponse
    },
  }),
}))

jest.mock("../wallets", () => {
  const signTransaction = jest.fn(async () => "signed-xdr")
  return {
    ...jest.requireActual("../wallets"),
    getWalletAdapter: () => ({
      metadata: { type: "freighter", name: "Freighter", supported: true },
      signTransaction,
    }),
    __mockSignTransaction: signTransaction,
  }
})
const { __mockSignTransaction } = jest.requireMock("../wallets") as {
  __mockSignTransaction: jest.Mock
}

import {
  depositLiquidity,
  getLiquidityPoolId,
  isLiquidityPoolSubmissionFailure,
  toLiquidityPoolAsset,
  withdrawLiquidity,
} from "./liquidityPool"
import { accountKey, liquidityPoolKey } from "../cache/keys"
import { onlineManager } from "../runtime/onlineManager"

function wallet(overrides: Partial<WalletState> = {}): WalletState {
  return {
    connected: true,
    connecting: false,
    address: source,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: "Test SDF Network ; September 2015",
    ...overrides,
  }
}

function runtime(
  overrides: Partial<LiquidityPoolRuntime> = {}
): LiquidityPoolRuntime & { queryStore: { invalidate: jest.Mock } } {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
    wallet: wallet(),
    queryStore: { invalidate: jest.fn() },
    ...overrides,
  } as LiquidityPoolRuntime & { queryStore: { invalidate: jest.Mock } }
}

const deposit = {
  poolId: POOL_ID,
  maxAmountA: "10",
  maxAmountB: "20",
  minPrice: "0.4",
  maxPrice: "0.6",
}
const withdraw = { poolId: POOL_ID, amount: "5", minAmountA: "1", minAmountB: "2" }

describe("actions/liquidityPool", () => {
  beforeEach(() => {
    operations = []
    submitResponse = { successful: true, hash: "abc123" }
    submitError = null
    browser = true
    canSign = true
    accountBalances = [{ asset_type: "liquidity_pool_shares", liquidity_pool_id: POOL_ID }]
    onlineManager.setOnline(true)
  })

  it("deposits with the pool operation and invalidates the account and the pool", async () => {
    const rt = runtime()
    await expect(depositLiquidity(rt, deposit)).resolves.toEqual({
      hash: "abc123",
      status: "success",
    })
    expect(operations).toEqual([
      {
        type: "deposit",
        params: {
          liquidityPoolId: POOL_ID,
          maxAmountA: "10",
          maxAmountB: "20",
          minPrice: "0.4",
          maxPrice: "0.6",
        },
      },
    ])
    const horizon = rt.networkConfig.horizonUrl
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(accountKey(horizon, "testnet", source))
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      liquidityPoolKey(horizon, "testnet", POOL_ID)
    )
  })

  it("withdraws with the pool operation", async () => {
    await withdrawLiquidity(runtime(), withdraw)
    expect(operations).toEqual([
      {
        type: "withdraw",
        params: { liquidityPoolId: POOL_ID, amount: "5", minAmountA: "1", minAmountB: "2" },
      },
    ])
  })

  it("throws WALLET_NOT_CONNECTED without a connected wallet, before any work", async () => {
    await expect(
      depositLiquidity(runtime({ wallet: wallet({ connected: false, address: null }) }), deposit)
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
    // The operation is built by the caller-facing function, but nothing is submitted.
    expect(operations).toHaveLength(1)
  })

  it("refuses to sign when transactions cannot be signed", async () => {
    canSign = false
    await expect(withdrawLiquidity(runtime(), withdraw)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("deposits under the React Native harness even though isBrowser() is false", async () => {
    browser = false
    canSign = true
    await expect(depositLiquidity(runtime(), deposit)).resolves.toMatchObject({
      status: "success",
    })
  })

  it.each([
    ["deposit", (rt: LiquidityPoolRuntime) => depositLiquidity(rt, deposit)],
    ["withdraw", (rt: LiquidityPoolRuntime) => withdrawLiquidity(rt, withdraw)],
  ])(
    "%s throws WRONG_NETWORK before the wallet opens on a network mismatch",
    async (_name, run) => {
      await expect(
        run(runtime({ wallet: wallet({ walletNetwork: "mainnet" }) }))
      ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
      expect(__mockSignTransaction).not.toHaveBeenCalled()
    }
  )

  it.each([
    ["deposit", () => depositLiquidity(runtime(), deposit)],
    ["withdraw", () => withdrawLiquidity(runtime(), withdraw)],
  ])("%s keeps the transaction hash on a 504", async (_name, run) => {
    submitError = { response: { status: 504 } }
    const error = await run().catch(e => e)
    expect(error).toMatchObject({ code: "TX_TIMEOUT", hash: "feedface" })
  })

  it("fails fast offline", async () => {
    onlineManager.setOnline(false)
    await expect(withdrawLiquidity(runtime(), withdraw)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      message: expect.stringContaining("offline"),
    })
  })

  it("marks an unsuccessful submission and keeps its hash, without invalidating", async () => {
    submitResponse = {
      successful: false,
      hash: "deadbeef",
      extras: { result_codes: { transaction: "tx_failed", operations: ["op_underfunded"] } },
    }
    const rt = runtime()
    const error = await depositLiquidity(rt, deposit).catch(e => e)
    expect(isLiquidityPoolSubmissionFailure(error)).toBe(true)
    expect(error.hash).toBe("deadbeef")
    expect(rt.queryStore.invalidate).not.toHaveBeenCalled()
  })

  it("maps a thrown network error", async () => {
    submitError = { response: { status: 429, data: {} } }
    await expect(depositLiquidity(runtime(), deposit)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    })
  })
})

describe("actions/liquidityPool — phases", () => {
  beforeEach(() => {
    operations = []
    submitResponse = { successful: true, hash: "abc123" }
    submitError = null
    browser = true
    accountBalances = [{ asset_type: "liquidity_pool_shares", liquidity_pool_id: POOL_ID }]
    onlineManager.setOnline(true)
  })

  it("reports building, signing, submitting, confirming for a deposit and a withdrawal", async () => {
    for (const run of [
      (rt: LiquidityPoolRuntime) => depositLiquidity(rt, deposit),
      (rt: LiquidityPoolRuntime) => withdrawLiquidity(rt, withdraw),
    ]) {
      const phases: string[] = []
      await run({ ...runtime(), onPhase: phase => phases.push(phase) })
      expect(phases).toEqual(["building", "signing", "submitting", "confirming"])
    }
  })
})

describe("actions/liquidityPool — pool share trustline", () => {
  const USDC = { code: "USDC", issuer: source }
  const EURC = { code: "EURC", issuer: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS" }

  beforeEach(() => {
    operations = []
    submitResponse = { successful: true, hash: "abc123" }
    submitError = null
    browser = true
    canSign = true
    accountBalances = [{ asset_type: "liquidity_pool_shares", liquidity_pool_id: POOL_ID }]
    __mockSignTransaction.mockClear()
    onlineManager.setOnline(true)
  })

  it("gives the same pool id for both asset orders", () => {
    const forward = getLiquidityPoolId({ assetA: "XLM", assetB: USDC })
    expect(forward).toMatch(/^[0-9a-f]{64}$/)
    expect(getLiquidityPoolId({ assetA: USDC, assetB: "XLM" })).toBe(forward)
    expect(getLiquidityPoolId({ assetA: USDC, assetB: EURC })).toBe(
      getLiquidityPoolId({ assetA: EURC, assetB: USDC })
    )
    expect(getLiquidityPoolId({ assetA: USDC, assetB: EURC })).not.toBe(forward)
  })

  it("sorts the pool's assets the way the protocol requires", () => {
    const pool = toLiquidityPoolAsset({ assetA: USDC, assetB: "XLM" })
    expect(pool.assetA.isNative()).toBe(true)
    expect(pool.assetB.getCode()).toBe("USDC")
    expect(pool.fee).toBe(30)
  })

  it.each([
    ["the same asset twice", { assetA: USDC, assetB: { ...USDC } }],
    ["a fee other than 30", { assetA: "XLM" as const, assetB: USDC, fee: 10 }],
    ["pool shares as a member", { assetA: "liquidity_pool_shares" as never, assetB: USDC }],
  ])("refuses %s", (_name, pair) => {
    expect(() => toLiquidityPoolAsset(pair)).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    )
  })

  it("refuses a deposit without the pool share trustline before signing (#701)", async () => {
    accountBalances = [{ asset_type: "native" }]
    const error = await depositLiquidity(runtime(), deposit).catch(e => e)
    expect(error).toMatchObject({
      code: "NO_TRUSTLINE",
      message: expect.stringContaining(POOL_ID),
    })
    expect(error.message).toContain("addTrustline({ pool: { assetA, assetB } })")
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("does not count a trustline for a different pool", async () => {
    accountBalances = [
      { asset_type: "liquidity_pool_shares", liquidity_pool_id: "ff".repeat(32) },
    ]
    await expect(depositLiquidity(runtime(), deposit)).rejects.toMatchObject({
      code: "NO_TRUSTLINE",
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("deposits when the account trusts the pool's shares", async () => {
    accountBalances = [{ asset_type: "liquidity_pool_shares", liquidity_pool_id: POOL_ID }]
    await expect(depositLiquidity(runtime(), deposit)).resolves.toMatchObject({
      status: "success",
    })
    expect(__mockSignTransaction).toHaveBeenCalled()
  })

  it("leaves withdrawals unaffected by a missing pool share trustline", async () => {
    accountBalances = [{ asset_type: "native" }]
    await expect(withdrawLiquidity(runtime(), withdraw)).resolves.toMatchObject({
      status: "success",
    })
  })

  it("returns NO_TRUSTLINE when a deposit fails for a missing pool share trustline", async () => {
    submitResponse = {
      successful: false,
      hash: "deadbeef",
      extras: { result_codes: { transaction: "tx_failed", operations: ["op_no_trust"] } },
    }
    await expect(depositLiquidity(runtime(), deposit)).rejects.toMatchObject({
      code: "NO_TRUSTLINE",
    })
  })
})
