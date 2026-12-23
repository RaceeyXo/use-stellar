import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { flushSync } from "svelte"
import {
  ANONYMOUS_SIMULATION_SOURCE,
  useSorobanContract,
  useContractEvents,
} from "./soroban.svelte.js"

const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org"
const TESTNET_CONTRACT_ID =
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4"

const mockSimulateContractCall = vi.fn()
const mockFetchContractEvents = vi.fn()

vi.mock("use-stellar/core", () => ({
  simulateContractCall: (...args: unknown[]) => mockSimulateContractCall(...args),
  fetchContractEvents: (...args: unknown[]) => mockFetchContractEvents(...args),
}))

describe("Soroban Svelte 5 runes (testnet)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("simulates a contract read using ANONYMOUS_SIMULATION_SOURCE and decodes the result", async () => {
    mockSimulateContractCall.mockResolvedValueOnce({ balance: "10000000" })

    let contract!: ReturnType<typeof useSorobanContract<{ balance: string }>>

    const cleanup = $effect.root(() => {
      contract = useSorobanContract<{ balance: string }>(() => ({
        contractId: TESTNET_CONTRACT_ID,
        method: "balance",
        args: [],
        rpcUrl: TESTNET_RPC_URL,
        network: "testnet",
      }))
    })

    flushSync()
    await vi.waitFor(() => {
      expect(contract.status).toBe("success")
    })

    expect(mockSimulateContractCall).toHaveBeenCalledTimes(1)
    expect(mockSimulateContractCall).toHaveBeenCalledWith(
      expect.objectContaining({
        contractId: TESTNET_CONTRACT_ID,
        method: "balance",
        sourceAccount: ANONYMOUS_SIMULATION_SOURCE,
      }),
    )
    expect(contract.data).toEqual({ balance: "10000000" })
    expect(contract.error).toBeNull()

    cleanup()
  })

  it("polls contract events and stops polling on teardown", async () => {
    vi.useFakeTimers()

    mockFetchContractEvents.mockResolvedValue({
      events: [{ id: "evt-1", type: "contract", ledger: 12345 }],
      latestLedger: 12345,
    })

    let eventsStore!: ReturnType<typeof useContractEvents>

    const cleanup = $effect.root(() => {
      eventsStore = useContractEvents(() => ({
        contractId: TESTNET_CONTRACT_ID,
        rpcUrl: TESTNET_RPC_URL,
        network: "testnet",
        pollInterval: 2_000,
      }))
    })

    flushSync()
    await vi.advanceTimersByTimeAsync(0)
    expect(mockFetchContractEvents).toHaveBeenCalledTimes(1)
    expect(eventsStore.events).toHaveLength(1)

    // Advance by 2 intervals -> 2 more polls (total 3)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(mockFetchContractEvents).toHaveBeenCalledTimes(3)

    // Teardown effect root -> polling must stop
    cleanup()

    await vi.advanceTimersByTimeAsync(10_000)
    expect(mockFetchContractEvents).toHaveBeenCalledTimes(3)
  })
})
