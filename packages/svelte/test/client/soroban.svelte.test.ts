import { nativeToScVal, rpc, StrKey } from "@stellar/stellar-sdk"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  ANONYMOUS_SIMULATION_SOURCE,
  useContractEvents,
  useSorobanContract,
} from "../../src/index.js"
import { TESTNET_ACCOUNT, settle, withContext } from "../helpers.js"

const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7))
const OTHER_CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 8))

/** A successful simulation whose return value is `value` (an ScVal, or a native value to convert). */
function simulationReturning(value: unknown) {
  return {
    id: "1",
    latestLedger: 1000,
    events: [],
    _parsed: true,
    transactionData: {},
    minResourceFee: "100",
    result: { auth: [], retval: isScVal(value) ? value : nativeToScVal(value) },
  } as unknown as rpc.Api.SimulateTransactionResponse
}

function isScVal(value: unknown): value is ReturnType<typeof nativeToScVal> {
  return typeof value === "object" && value !== null && "toXDR" in value
}

afterEach(() => {
  document.body.innerHTML = ""
  vi.useRealTimers()
})

describe("useSorobanContract", () => {
  it("simulates the call on testnet and decodes the returned ScVal", async () => {
    const simulate = vi
      .spyOn(rpc.Server.prototype, "simulateTransaction")
      .mockResolvedValue(simulationReturning("hello"))
    const { value: read, destroy } = withContext(() =>
      useSorobanContract<string>({
        contractId: CONTRACT,
        method: "greet",
        args: [nativeToScVal("world", { type: "symbol" })],
      })
    )
    await settle()

    expect(read.error).toBeNull()
    expect(simulate).toHaveBeenCalledTimes(1)
    expect(read.data).toBe("hello")
    expect(read.error).toBeNull()
    // No wallet is needed: the read simulates from the anonymous source.
    const tx = simulate.mock.calls[0][0] as { source: string; networkPassphrase: string }
    expect(tx.source).toBe(ANONYMOUS_SIMULATION_SOURCE)
    expect(tx.networkPassphrase).toBe("Test SDF Network ; September 2015")
    destroy()
  })

  it("waits for a contract and method, and follows reactive inputs", async () => {
    const simulate = vi
      .spyOn(rpc.Server.prototype, "simulateTransaction")
      .mockImplementation(async () => simulationReturning(nativeToScVal(42, { type: "u32" })))
    const input = $state<{ contractId: string | null; method: string }>({
      contractId: null,
      method: "count",
    })
    const { value: read, destroy } = withContext(() =>
      useSorobanContract<number>(() => ({ contractId: input.contractId, method: input.method }))
    )
    await settle()
    expect(simulate).not.toHaveBeenCalled()
    expect(read.loading).toBe(false)

    input.contractId = CONTRACT
    flushSync()
    await settle()
    expect(simulate).toHaveBeenCalledTimes(1)
    expect(read.data).toBe(42)

    input.contractId = OTHER_CONTRACT
    flushSync()
    await settle()
    expect(simulate).toHaveBeenCalledTimes(2)
    destroy()
  })

  it("passes a given source account through", async () => {
    const simulate = vi
      .spyOn(rpc.Server.prototype, "simulateTransaction")
      .mockResolvedValue(simulationReturning(1))
    const { destroy } = withContext(() =>
      useSorobanContract({ contractId: CONTRACT, method: "m", sourceAccount: TESTNET_ACCOUNT })
    )
    await settle()
    expect((simulate.mock.calls[0][0] as { source: string }).source).toBe(TESTNET_ACCOUNT)
    destroy()
  })

  it("reports a failed simulation as SIMULATION_FAILED", async () => {
    vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockResolvedValue({
      id: "1",
      latestLedger: 1000,
      events: [],
      _parsed: true,
      error: "contract trapped",
    } as unknown as rpc.Api.SimulateTransactionResponse)
    const { value: read, destroy } = withContext(() =>
      useSorobanContract({ contractId: CONTRACT, method: "boom", maxRetries: 0 })
    )
    await settle()
    expect(read.error?.code).toBe("SIMULATION_FAILED")
    expect(read.data).toBeNull()
    destroy()
  })
})

describe("useContractEvents", () => {
  function stubRpc() {
    vi.spyOn(rpc.Server.prototype, "getLatestLedger").mockResolvedValue({
      id: "x",
      sequence: 1000,
      protocolVersion: 22,
    } as unknown as rpc.Api.GetLatestLedgerResponse)
    return vi.spyOn(rpc.Server.prototype, "getEvents").mockResolvedValue({
      events: [],
      latestLedger: 1000,
      cursor: "",
    } as unknown as rpc.Api.GetEventsResponse)
  }

  it("polls on an interval and stops polling on teardown", async () => {
    vi.useFakeTimers()
    const getEvents = stubRpc()
    const { value: events, destroy } = withContext(() =>
      useContractEvents({ contractIds: [CONTRACT], interval: 1_000 })
    )
    await vi.advanceTimersByTimeAsync(0)
    const afterFirst = getEvents.mock.calls.length
    expect(afterFirst).toBeGreaterThan(0)

    await vi.advanceTimersByTimeAsync(3_000)
    const whileMounted = getEvents.mock.calls.length
    expect(whileMounted).toBeGreaterThan(afterFirst)
    expect(events.latestLedger).toBe(1000)

    destroy()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(getEvents.mock.calls.length).toBe(whileMounted)
  })

  it("does not poll while disabled or with no contracts", async () => {
    vi.useFakeTimers()
    const getEvents = stubRpc()
    const first = withContext(() =>
      useContractEvents({ contractIds: [CONTRACT], interval: 1_000, enabled: false })
    )
    const second = withContext(() => useContractEvents({ contractIds: [], interval: 1_000 }))
    await vi.advanceTimersByTimeAsync(5_000)
    expect(getEvents).not.toHaveBeenCalled()
    expect(first.value.events).toEqual([])
    first.destroy()
    second.destroy()
  })
})
