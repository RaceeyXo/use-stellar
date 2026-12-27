/**
 * useSendPayment — XDR and transaction-building tests  (issue #231)
 *
 * These tests were impossible before issue #231 because the SDK mock did not
 * export TransactionBuilder, Asset, Operation, Networks, BASE_FEE, or Memo.
 * They now run against the real SDK encoding logic via an inline jest.mock
 * factory that calls jest.requireActual from the test-file context (where it
 * reliably bypasses moduleNameMapper).
 *
 * What is covered:
 *  - A full XLM payment transaction is built, signed (mocked signer that
 *    round-trips XDR), and submitted. Result hash matches the mocked response.
 *  - The produced XDR parses cleanly through TransactionBuilder.fromXdr,
 *    proving real SDK encoding is exercised, not a fake.
 *  - A text memo is embedded when the memo option is provided.
 *  - An issued-asset payment sets the correct asset code and issuer.
 *  - WALLET_NOT_CONNECTED is thrown (and code is on the thrown object)
 *    before any Horizon call when the wallet is disconnected.
 *  - VALIDATION_ERROR is thrown when send() is called outside a browser context.
 *  - Error isolation: a rejected submitTransaction does not corrupt state for
 *    the next successful send() call.
 *
 * NOTE ON EARLY-EXIT ERROR CODES:
 *   WALLET_NOT_CONNECTED and VALIDATION_ERROR are thrown directly in the hook
 *   before setError() is called. The hook's `error` state therefore remains
 *   null for those cases — the code lives only on the thrown StellarError
 *   object. This is the current documented behaviour. See the assertions below.
 */

import React from "react"
import { renderHook, act } from "@testing-library/react"
import { useSendPayment } from "./useSendPayment"
import { StellarProvider } from "../context/StellarProvider"
import {
  createMockHorizonServer,
  mockAccountRecord,
  mockSubmitResponse,
  TESTNET_ADDRESS_A,
  TESTNET_ADDRESS_B,
} from "../__mocks__/@stellar/stellar-sdk"
import { QueryStore } from "../cache"
import type { ReactNode } from "react"
import type { WalletState } from "../types"

// Testnet passphrase, defined by SDF and stable. Declared here rather than
// imported so it does not travel through the SDK moduleNameMapper.
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015"

/** A real store per test — the hook invalidates the sender's cache on success. */
let mockQueryStore = new QueryStore()

// ── SDK mock ──────────────────────────────────────────────────────────────────
// Provide an explicit factory so jest.requireActual is called from the test
// file's module context, where it reliably bypasses moduleNameMapper.
// The Horizon.Server constructor is still mocked — network calls stay local.
jest.mock("@stellar/stellar-sdk", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const real = jest.requireActual<any>("@stellar/stellar-sdk")
  return {
    ...real,
    Horizon: {
      ...real.Horizon,
      Server: jest.fn().mockImplementation(() => ({})),
    },
  }
})

// ── Other module mocks ────────────────────────────────────────────────────────
// Mock ../utils so getHorizonServer returns our per-test server instance.
// canSignTransactions is a jest.fn() so tests can override it with mockReturnValueOnce.
jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: jest.fn().mockReturnValue(true),
  getHorizonServer: jest.fn(),
}))

jest.mock("../wallets", () => ({
  ...jest.requireActual("../wallets"),
  getWalletAdapter: jest.fn(),
}))

// Inject wallet state via context mock.
const mockSetWallet = jest.fn()
let mockWalletState: WalletState = {
  connected: true,
  connecting: false,
  address: TESTNET_ADDRESS_A,
  network: "testnet",
  wallet: "freighter",
  error: null,
  walletNetwork: "testnet",
  walletName: "Freighter",
}

jest.mock("../context/StellarProvider", () => {
  const actual = jest.requireActual("../context/StellarProvider")
  return {
    ...actual,
    useStellarContext: () => ({
      network: "testnet",
      networkConfig: {
        network: "testnet",
        networkPassphrase: TESTNET_PASSPHRASE,
        horizonUrl: "https://horizon-testnet.stellar.org",
        sorobanUrl: "https://soroban-testnet.stellar.org",
      },
      wallet: mockWalletState,
      setWallet: mockSetWallet,
      queryStore: mockQueryStore,
    }),
  }
})

// ── Post-mock imports ─────────────────────────────────────────────────────────
import { getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { TransactionBuilder } from "@stellar/stellar-sdk"

const mockGetHorizonServer = getHorizonServer as jest.Mock
const mockGetWalletAdapter = getWalletAdapter as jest.Mock

// ── Helpers ───────────────────────────────────────────────────────────────────

function wrapper({ children }: { children: ReactNode }) {
  return <StellarProvider network="testnet">{children}</StellarProvider>
}

/**
 * Wire a fresh per-test server and wallet adapter.
 * The signer round-trips XDR through the real TransactionBuilder so failures
 * in the XDR encoding path surface as test failures, not mock noise.
 */
function setupMocks() {
  const server = createMockHorizonServer()
  mockGetHorizonServer.mockReturnValue(server)

  const signTransaction = jest.fn().mockImplementation((xdrStr: string) => {
    // Round-trip through real TransactionBuilder — proves encoding is genuine.
    const tx = TransactionBuilder.fromXdr(xdrStr, TESTNET_PASSPHRASE)
    return Promise.resolve(tx.toXdr())
  })

  mockGetWalletAdapter.mockReturnValue({
    signTransaction,
    metadata: { name: "Freighter" },
  })

  return { server, signTransaction }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("useSendPayment — transaction building (real SDK)", () => {
  beforeEach(() => {
    // resetMocks:true clears jest.fn() implementations between tests.
    // Restore canSignTransactions to true (browser context) for each test.
    const utilsMock = jest.requireMock("../utils") as { canSignTransactions: jest.Mock }
    utilsMock.canSignTransactions.mockReturnValue(true)

    mockQueryStore = new QueryStore()
    mockWalletState = {
      connected: true,
      connecting: false,
      address: TESTNET_ADDRESS_A,
      network: "testnet",
      wallet: "freighter",
      error: null,
      walletNetwork: "testnet",
      walletName: "Freighter",
    }
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it("builds a valid XLM payment and returns the submit hash", async () => {
    const { server } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "10" })
    })

    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.result).toEqual({ hash: mockSubmitResponse.hash, status: "success" })
    expect(server.loadAccount).toHaveBeenCalledWith(TESTNET_ADDRESS_A)
    expect(server.submitTransaction).toHaveBeenCalledTimes(1)
  })

  it("refreshes the sender's and recipient's balance, payments and history, and no other account", async () => {
    setupMocks()
    const horizon = "https://horizon-testnet.stellar.org"
    const OTHER = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
    const keys = (address: string) => [
      ["account", horizon, "testnet", address],
      ["payments", horizon, "testnet", address, 10, "desc", ""],
      ["transactionHistory", horizon, "testnet", address, 20, "desc", ""],
    ]
    for (const key of [...keys(TESTNET_ADDRESS_A), ...keys(TESTNET_ADDRESS_B), ...keys(OTHER)])
      mockQueryStore.setData(key, "cached")

    const { result } = renderHook(() => useSendPayment(), { wrapper })
    await act(async () => {
      await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "10" })
    })

    for (const key of [...keys(TESTNET_ADDRESS_A), ...keys(TESTNET_ADDRESS_B)])
      expect(mockQueryStore.isFresh(key)).toBe(false)
    for (const key of keys(OTHER)) expect(mockQueryStore.isFresh(key)).toBe(true)
  })

  it("produces XDR that round-trips through TransactionBuilder.fromXdr", async () => {
    const { signTransaction } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "5" })
    })

    expect(result.current.error).toBeNull()
    expect(signTransaction).toHaveBeenCalledTimes(1)

    const [unsignedXdr] = signTransaction.mock.calls[0] as [string]
    // Real SDK must parse the XDR without throwing.
    expect(() => TransactionBuilder.fromXdr(unsignedXdr, TESTNET_PASSPHRASE)).not.toThrow()
  })

  it("includes a text memo in the transaction when memo option is provided", async () => {
    const { signTransaction } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      await result.current.send({
        to: TESTNET_ADDRESS_B,
        asset: "XLM",
        amount: "1",
        memo: "invoice-42",
      })
    })

    expect(result.current.error).toBeNull()

    const [unsignedXdr] = signTransaction.mock.calls[0] as [string]
    const parsed = TransactionBuilder.fromXdr(unsignedXdr, TESTNET_PASSPHRASE)
    // fromXdr returns Transaction | FeeBumpTransaction; only Transaction has memo.
    if (!("memo" in parsed)) throw new Error("Expected Transaction, not FeeBumpTransaction")
    expect(
      parsed.memo.value instanceof Uint8Array
        ? Buffer.from(parsed.memo.value).toString()
        : parsed.memo.value
    ).toBe("invoice-42")
  })

  it("builds an issued-asset payment with correct asset code and issuer", async () => {
    const { signTransaction } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      await result.current.send({
        to: TESTNET_ADDRESS_B,
        asset: { code: "USDC", issuer: TESTNET_ADDRESS_B },
        amount: "100",
      })
    })

    expect(result.current.error).toBeNull()

    const [unsignedXdr] = signTransaction.mock.calls[0] as [string]
    const parsed = TransactionBuilder.fromXdr(unsignedXdr, TESTNET_PASSPHRASE)
    if (!("operations" in parsed)) throw new Error("Expected Transaction")

    const op = parsed.operations[0] as { asset?: { code: string; issuer: string } }
    expect(op.asset?.code).toBe("USDC")
    expect(op.asset?.issuer).toBe(TESTNET_ADDRESS_B)
  })

  it("uses mockAccountRecord as the transaction source account", async () => {
    const { server } = setupMocks()
    server.loadAccount.mockResolvedValue(mockAccountRecord)

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "1" })
    })

    expect(result.current.error).toBeNull()
    expect(server.loadAccount).toHaveBeenCalledWith(TESTNET_ADDRESS_A)
  })

  // ── Error cases ────────────────────────────────────────────────────────────

  it("throws WALLET_NOT_CONNECTED (on thrown object) before any Horizon call when disconnected", async () => {
    mockWalletState = { ...mockWalletState, connected: false, address: null, wallet: null }
    const { server } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    let caught: unknown = null
    await act(async () => {
      try {
        await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "1" })
      } catch (e) {
        caught = e
      }
    })

    expect(caught).not.toBeNull()
    // The early-exit guard throws directly without calling setError, so
    // result.current.error is null. The code lives on the thrown StellarError.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((caught as any).code).toBe("WALLET_NOT_CONNECTED")
    expect(result.current.error).toBeNull()
    expect(server.loadAccount).not.toHaveBeenCalled()
    expect(server.submitTransaction).not.toHaveBeenCalled()
  })

  it("throws VALIDATION_ERROR (on thrown object) when canSignTransactions() returns false", async () => {
    const utilsMock = jest.requireMock("../utils") as { canSignTransactions: jest.Mock }
    utilsMock.canSignTransactions.mockReturnValueOnce(false)
    const { server } = setupMocks()

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    let caught: unknown = null
    await act(async () => {
      try {
        await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "1" })
      } catch (e) {
        caught = e
      }
    })

    expect(caught).not.toBeNull()
    expect((caught as Error).message).toContain(
      "Transaction signing is only available in the browser or React Native."
    )
    // Same early-exit pattern — result.current.error stays null.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((caught as any).code).toBe("VALIDATION_ERROR")
    expect(result.current.error).toBeNull()
    expect(server.loadAccount).not.toHaveBeenCalled()
  })

  it("sets loading to false and error.message after a submission failure", async () => {
    const { server } = setupMocks()
    server.submitTransaction.mockRejectedValueOnce(new Error("Network timeout"))

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    await act(async () => {
      try {
        await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "1" })
      } catch {
        // expected throw
      }
    })

    expect(result.current.loading).toBe(false)
    expect(result.current.error).not.toBeNull()
  })

  // ── Error isolation ────────────────────────────────────────────────────────
  // Proves that a failed send() does not corrupt state for the next send().
  // This was impossible to test with the old shared-singleton mock.

  it("error isolation: a failed send does not affect the following successful send", async () => {
    const { server } = setupMocks()
    server.submitTransaction.mockRejectedValueOnce(new Error("Horizon overloaded"))

    const { result } = renderHook(() => useSendPayment(), { wrapper })

    // First send — expected to fail.
    let firstError: unknown = null
    await act(async () => {
      try {
        await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "1" })
      } catch (e) {
        firstError = e
      }
    })

    expect((firstError as Error)?.message).toBe("Horizon overloaded")
    expect(result.current.error?.message).toBe("Horizon overloaded")
    expect(result.current.result).toBeNull()
    expect(result.current.loading).toBe(false)

    // Clear the error state.
    act(() => result.current.reset())
    expect(result.current.error).toBeNull()
    expect(result.current.result).toBeNull()

    // Second send — submitTransaction now falls through to the default success mock.
    await act(async () => {
      await result.current.send({ to: TESTNET_ADDRESS_B, asset: "XLM", amount: "2" })
    })

    // Second send must succeed with clean state.
    expect(result.current.error).toBeNull()
    expect(result.current.result?.hash).toBe(mockSubmitResponse.hash)
    expect(server.submitTransaction).toHaveBeenCalledTimes(2)
  })
})
