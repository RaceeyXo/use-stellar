import {
  Horizon,
  Networks,
  SorobanDataBuilder,
  rpc,
  TESTNET_ADDRESS_A,
  TransactionBuilder,
  createMockSorobanServer,
  mockAccountData,
  mockHorizonServer,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk"
import { onlineManager, registerWalletAdapter, useSorobanWrite, useWallet } from "../index"
import type { StellarError } from "../index"
import { act, renderHookWithStellar, setAppState, setOnline } from "../test-utils"
import { assertNoDomGlobals } from "../test-utils/platform"

const CONTRACT_ID = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM"
const WALLET_TYPE = "native-test-wallet" as never
const TX_HASH = "a".repeat(64)

/** 2^100 + 12345: far above Number.MAX_SAFE_INTEGER, and wider than 64 bits. */
const BIG_I128 = 2n ** 100n + 12345n
/** Just past Number.MAX_SAFE_INTEGER (2^53 - 1), where a Number cast first loses digits. */
const JUST_ABOVE_2_53 = 2n ** 53n + 1n

const rpcStatus = rpc.Api.GetTransactionStatus

let server: ReturnType<typeof createMockSorobanServer>
let signTransaction: jest.Mock
/** The network the test wallet reports about itself. */
let walletNetworkState: { network: "testnet" | "futurenet"; networkPassphrase: string }

/** `xdr` is a value in the SDK mock, so its types are reached through it. */
type ScVal = ReturnType<typeof xdr.ScVal.scvVoid>

function simulationSuccess(retval: ScVal = xdr.ScVal.scvVoid()) {
  return {
    _parsed: true,
    id: "1",
    latestLedger: 100,
    events: [],
    transactionData: new SorobanDataBuilder(),
    minResourceFee: "100",
    result: { auth: [], retval },
  }
}

function successfulTransaction(returnValue?: ScVal) {
  return { status: rpcStatus.SUCCESS, returnValue }
}

/** Mounts the hook under the native provider with a connected wallet. */
async function mountConnected() {
  const mounted = await renderHookWithStellar(() => ({
    write: useSorobanWrite<unknown>(),
    wallet: useWallet(),
  }))
  await act(async () => {
    await mounted.result.current.wallet.connect(WALLET_TYPE)
  })
  expect(mounted.result.current.wallet.connected).toBe(true)
  return mounted
}

/** Reads the first contract-call argument out of a built transaction. */
function firstArgOf(tx: { toXdr(): string }, passphrase = Networks.TESTNET): bigint {
  const built = TransactionBuilder.fromXdr(tx.toXdr(), passphrase)
  const [operation] = (
    built as unknown as {
      operations: Array<{ func: { invokeContract: { args: ScVal[] } } }>
    }
  ).operations
  const { args } = operation.func.invokeContract
  return scValToNative(args[0]) as bigint
}

function errorOf(promise: Promise<unknown>): Promise<StellarError> {
  return promise.then(
    () => {
      throw new Error("expected invoke() to reject")
    },
    (error: StellarError) => error
  )
}

describe("useSorobanWrite on React Native", () => {
  beforeAll(() => {
    signTransaction = jest.fn()
    registerWalletAdapter(
      {
        metadata: { type: WALLET_TYPE, name: "Native Test Wallet", supported: true },
        isAvailable: async () => true,
        connect: async network => ({
          address: TESTNET_ADDRESS_A,
          wallet: WALLET_TYPE,
          network,
          networkPassphrase: Networks.TESTNET,
        }),
        getNetworkDetails: async () => walletNetworkState,
        signTransaction: (...args: unknown[]) => signTransaction(...args),
      },
      { override: true }
    )
  })

  beforeEach(() => {
    server = createMockSorobanServer()
    ;(rpc.Server as jest.Mock).mockImplementation(() => server)
    ;(Horizon.Server as jest.Mock).mockImplementation(() => mockHorizonServer)
    mockHorizonServer.loadAccount.mockResolvedValue(mockAccountData)

    server.simulateTransaction.mockResolvedValue(simulationSuccess())
    server.sendTransaction.mockResolvedValue({ status: "PENDING", hash: TX_HASH })
    server.getTransaction.mockResolvedValue(successfulTransaction())

    // Echo the XDR back: a wallet that signs what it was handed.
    signTransaction.mockReset()
    signTransaction.mockImplementation(async (txXdr: string) => txXdr)
    walletNetworkState = { network: "testnet", networkPassphrase: Networks.TESTNET }
  })

  describe("initial load", () => {
    it("starts idle and makes no network or wallet call on mount", async () => {
      assertNoDomGlobals()
      const { result, unmount } = await renderHookWithStellar(() => useSorobanWrite())

      expect(result.current.loading).toBe(false)
      expect(result.current.error).toBeNull()
      expect(result.current.result).toBeNull()
      expect(typeof result.current.invoke).toBe("function")
      expect(typeof result.current.reset).toBe("function")
      expect(server.simulateTransaction).not.toHaveBeenCalled()
      expect(mockHorizonServer.loadAccount).not.toHaveBeenCalled()
      expect(signTransaction).not.toHaveBeenCalled()
      await unmount()
    })

    it("runs simulate, sign, send and poll for a connected wallet", async () => {
      server.getTransaction.mockResolvedValue(successfulTransaction(xdr.ScVal.scvU32(7)))
      const { result, unmount } = await mountConnected()

      let outcome: { hash: string; result: unknown } | undefined
      await act(async () => {
        outcome = await result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })

      expect(outcome).toEqual({ hash: TX_HASH, result: 7 })
      expect(result.current.write.result).toEqual({ hash: TX_HASH, result: 7 })
      expect(result.current.write.loading).toBe(false)
      expect(result.current.write.error).toBeNull()
      expect(server.simulateTransaction).toHaveBeenCalledTimes(1)
      expect(signTransaction).toHaveBeenCalledTimes(1)
      expect(signTransaction.mock.calls[0][1]).toMatchObject({
        address: TESTNET_ADDRESS_A,
        networkPassphrase: Networks.TESTNET,
      })
      expect(server.sendTransaction).toHaveBeenCalledTimes(1)
      expect(server.getTransaction).toHaveBeenCalledWith(TX_HASH)
      await unmount()
    })

    it("clears loading, error and result with reset()", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => {
        await result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })
      expect(result.current.write.result).not.toBeNull()

      await act(async () => result.current.write.reset())

      expect(result.current.write.result).toBeNull()
      expect(result.current.write.error).toBeNull()
      expect(result.current.write.loading).toBe(false)
      await unmount()
    })
  })

  describe("app foreground and background", () => {
    it("never re-sends a transaction when the app returns to the foreground", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => {
        await result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })
      const sends = server.sendTransaction.mock.calls.length
      const signs = signTransaction.mock.calls.length

      await act(async () => setAppState("background"))
      await act(async () => setAppState("active"))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000)
      })

      // A write is an action, not a query: a foreground change must not repeat it.
      expect(server.sendTransaction).toHaveBeenCalledTimes(sends)
      expect(signTransaction).toHaveBeenCalledTimes(signs)
      expect(server.simulateTransaction).toHaveBeenCalledTimes(1)
      expect(result.current.write.result?.hash).toBe(TX_HASH)
      await unmount()
    })

    it("can invoke again once the app is back in the foreground", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => setAppState("background"))
      await act(async () => setAppState("active"))

      await act(async () => {
        await result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })

      expect(result.current.write.result?.hash).toBe(TX_HASH)
      expect(server.sendTransaction).toHaveBeenCalledTimes(1)
      await unmount()
    })
  })

  describe("offline", () => {
    // `onlineManager` attaches the NetInfo signal only while something subscribes
    // to it, which a mounted query hook (useBalance, useAccount, ...) does in a real
    // app. A write-only tree subscribes to nothing; that case is covered separately.
    let detachSignal: () => void
    beforeEach(() => {
      detachSignal = onlineManager.subscribe(() => undefined)
    })
    afterEach(() => detachSignal())

    it("fails fast with NETWORK_ERROR and signs and submits nothing", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => setOnline(false))

      let error: StellarError | undefined
      await act(async () => {
        error = await errorOf(
          result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
        )
      })

      expect(error?.code).toBe("NETWORK_ERROR")
      expect(error?.message).toMatch(/offline/i)
      expect(result.current.write.error?.code).toBe("NETWORK_ERROR")
      expect(mockHorizonServer.loadAccount).not.toHaveBeenCalled()
      expect(server.simulateTransaction).not.toHaveBeenCalled()
      expect(signTransaction).not.toHaveBeenCalled()
      expect(server.sendTransaction).not.toHaveBeenCalled()
      await unmount()
    })

    it("does not queue the write: reconnecting alone sends nothing", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => setOnline(false))
      let error: StellarError | undefined
      await act(async () => {
        error = await errorOf(
          result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
        )
      })
      expect(error?.code).toBe("NETWORK_ERROR")

      await act(async () => setOnline(true))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000)
      })

      expect(server.sendTransaction).not.toHaveBeenCalled()
      expect(signTransaction).not.toHaveBeenCalled()
      await unmount()
    })

    it("succeeds on a retry after reconnecting", async () => {
      const { result, unmount } = await mountConnected()
      await act(async () => setOnline(false))
      await act(async () => {
        await errorOf(result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" }))
      })

      await act(async () => setOnline(true))
      await act(async () => {
        await result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })

      expect(result.current.write.error).toBeNull()
      expect(result.current.write.result?.hash).toBe(TX_HASH)
      expect(server.sendTransaction).toHaveBeenCalledTimes(1)
      await unmount()
    })
  })

  // Nothing else subscribes to `onlineManager` here: the write hook itself must
  // keep the NetInfo signal attached.
  it("fails fast offline even when only the write hook is mounted", async () => {
    const { result, unmount } = await mountConnected()
    await act(async () => setOnline(false))

    let error: StellarError | undefined
    await act(async () => {
      error = await errorOf(
        result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      )
    })

    expect(error?.code).toBe("NETWORK_ERROR")
    expect(server.sendTransaction).not.toHaveBeenCalled()
    await unmount()
  })

  describe("error codes", () => {
    async function invokeExpectingError(
      options: { timeout?: number } = {},
      advanceMs = 0
    ): Promise<{ error: StellarError; hook: Awaited<ReturnType<typeof mountConnected>> }> {
      const hook = await mountConnected()
      let error: StellarError | undefined
      await act(async () => {
        const pending = errorOf(
          hook.result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump", ...options })
        )
        if (advanceMs) await jest.advanceTimersByTimeAsync(advanceMs)
        error = await pending
      })
      return { error: error as StellarError, hook }
    }

    it("reports WALLET_NOT_CONNECTED before any network call", async () => {
      const { result, unmount } = await renderHookWithStellar(() => useSorobanWrite())

      let error: StellarError | undefined
      await act(async () => {
        error = await errorOf(result.current.invoke({ contractId: CONTRACT_ID, method: "bump" }))
      })

      expect(error?.code).toBe("WALLET_NOT_CONNECTED")
      expect(result.current.error?.code).toBe("WALLET_NOT_CONNECTED")
      expect(mockHorizonServer.loadAccount).not.toHaveBeenCalled()
      await unmount()
    })

    it("reports WRONG_NETWORK when the wallet is on another network", async () => {
      walletNetworkState = { network: "futurenet", networkPassphrase: Networks.FUTURENET }

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("WRONG_NETWORK")
      expect(server.simulateTransaction).not.toHaveBeenCalled()
      expect(signTransaction).not.toHaveBeenCalled()
      await hook.unmount()
    })

    it("reports SIMULATION_FAILED and signs nothing", async () => {
      server.simulateTransaction.mockResolvedValue({ error: "HostError: contract trapped" })

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("SIMULATION_FAILED")
      expect(error.message).toContain("contract trapped")
      expect(signTransaction).not.toHaveBeenCalled()
      expect(server.sendTransaction).not.toHaveBeenCalled()
      await hook.unmount()
    })

    it("reports RESTORE_PREAMBLE_REQUIRED for archived state", async () => {
      server.simulateTransaction.mockResolvedValue({
        ...simulationSuccess(),
        restorePreamble: {
          minResourceFee: "100",
          transactionData: new SorobanDataBuilder(),
        },
      })

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("RESTORE_PREAMBLE_REQUIRED")
      expect(signTransaction).not.toHaveBeenCalled()
      await hook.unmount()
    })

    it("reports TRANSACTION_FAILED when submission is rejected", async () => {
      server.sendTransaction.mockResolvedValue({
        status: "ERROR",
        hash: TX_HASH,
        errorResult: { result: { type: "txBadSeq" } },
      })

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("TRANSACTION_FAILED")
      expect(error.message).toContain("txBadSeq")
      expect(error.hash).toBe(TX_HASH)
      await hook.unmount()
    })

    it("reports TRANSACTION_FAILED when the transaction fails on-chain", async () => {
      server.getTransaction.mockResolvedValue({ status: rpcStatus.FAILED, resultXdr: "AAAA" })

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("TRANSACTION_FAILED")
      expect(error.hash).toBe(TX_HASH)
      await hook.unmount()
    })

    it("reports TX_TIMEOUT with the hash while the transaction is still unknown", async () => {
      server.getTransaction.mockResolvedValue({ status: rpcStatus.NOT_FOUND })

      const { error, hook } = await invokeExpectingError({ timeout: 1_000 }, 5_000)

      expect(error.code).toBe("TX_TIMEOUT")
      expect(error.hash).toBe(TX_HASH)
      await hook.unmount()
    })

    it("surfaces a wallet rejection and leaves the transaction unsent", async () => {
      signTransaction.mockRejectedValue(new Error("User declined access"))

      const { error, hook } = await invokeExpectingError()

      expect(error.code).toBe("WALLET_REQUEST_REJECTED")
      expect(server.sendTransaction).not.toHaveBeenCalled()
      expect(hook.result.current.write.loading).toBe(false)
      await hook.unmount()
    })

    it("clears a previous error when the next invoke succeeds", async () => {
      server.simulateTransaction.mockResolvedValueOnce({ error: "HostError: trapped" })
      const { error, hook } = await invokeExpectingError()
      expect(error.code).toBe("SIMULATION_FAILED")

      await act(async () => {
        await hook.result.current.write.invoke({ contractId: CONTRACT_ID, method: "bump" })
      })

      expect(hook.result.current.write.error).toBeNull()
      expect(hook.result.current.write.result?.hash).toBe(TX_HASH)
      await hook.unmount()
    })
  })

  describe("i128 arguments under Hermes-style globals", () => {
    it("has no DOM globals, as on Hermes", () => {
      assertNoDomGlobals()
      expect(typeof BigInt).toBe("function")
    })

    it("keeps an i128 above 2^53 intact through simulate, sign and submit", async () => {
      server.getTransaction.mockResolvedValue(
        successfulTransaction(nativeToScVal(BIG_I128, { type: "i128" }))
      )
      const { result, unmount } = await mountConnected()

      let outcome: { hash: string; result: unknown } | undefined
      await act(async () => {
        outcome = await result.current.write.invoke({
          contractId: CONTRACT_ID,
          method: "transfer",
          args: [nativeToScVal(BIG_I128, { type: "i128" })],
        })
      })

      // Simulate: the transaction handed to the RPC carries the exact value.
      const simulated = server.simulateTransaction.mock.calls[0][0]
      expect(firstArgOf(simulated)).toBe(BIG_I128)

      // Sign: the XDR the wallet was asked to sign carries it too.
      const toSign = signTransaction.mock.calls[0][0] as string
      expect(firstArgOf({ toXdr: () => toSign })).toBe(BIG_I128)

      // Submit: and so does the transaction that was sent.
      const sent = server.sendTransaction.mock.calls[0][0]
      expect(firstArgOf(sent)).toBe(BIG_I128)

      // The decoded return value is still a bigint, not a rounded Number.
      expect(typeof outcome?.result).toBe("bigint")
      expect(outcome?.result).toBe(BIG_I128)
      expect(result.current.write.result?.result).toBe(BIG_I128)
      await unmount()
    })

    it("does not round a value one past 2^53 to a neighbouring Number", async () => {
      expect(BigInt(Number(JUST_ABOVE_2_53))).not.toBe(JUST_ABOVE_2_53)
      server.getTransaction.mockResolvedValue(
        successfulTransaction(nativeToScVal(JUST_ABOVE_2_53, { type: "i128" }))
      )
      const { result, unmount } = await mountConnected()

      await act(async () => {
        await result.current.write.invoke({
          contractId: CONTRACT_ID,
          method: "transfer",
          args: [nativeToScVal(JUST_ABOVE_2_53, { type: "i128" })],
        })
      })

      expect(firstArgOf(server.sendTransaction.mock.calls[0][0])).toBe(JUST_ABOVE_2_53)
      expect(result.current.write.result?.result).toBe(JUST_ABOVE_2_53)
      await unmount()
    })

    it("keeps a negative i128 below -2^53 intact", async () => {
      const negative = -BIG_I128
      server.getTransaction.mockResolvedValue(
        successfulTransaction(nativeToScVal(negative, { type: "i128" }))
      )
      const { result, unmount } = await mountConnected()

      await act(async () => {
        await result.current.write.invoke({
          contractId: CONTRACT_ID,
          method: "transfer",
          args: [nativeToScVal(negative, { type: "i128" })],
        })
      })

      expect(firstArgOf(server.sendTransaction.mock.calls[0][0])).toBe(negative)
      expect(result.current.write.result?.result).toBe(negative)
      await unmount()
    })
  })
})
