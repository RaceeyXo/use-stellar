import * as core from "use-stellar/core"
import { createStellarTestHarness } from "./test-utils"
import { useFeeStats } from "./useFeeStats"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchFeeStats: jest.fn(),
}))

const fetchFeeStats = core.fetchFeeStats as jest.MockedFunction<typeof core.fetchFeeStats>

type Stats = Awaited<ReturnType<typeof core.fetchFeeStats>>

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  fetchFeeStats.mockResolvedValue({
    baseFee: "100",
    mode: "100",
    percentiles: {
      p10: "100",
      p50: "13613",
      p90: "74042",
      p95: "211468",
      p99: "228438",
    },
  } as Stats)
})

test("fetches fee stats through the core query", async () => {
  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeNull()
  expect(result.baseFee.value).toBe("100")
  expect(result.isSurging.value).toBe(false)
  expect(result.percentiles.value).toEqual({
    p10: "100",
    p50: "13613",
    p90: "74042",
    p95: "211468",
    p99: "228438",
  })
  expect(result.lastUpdated.value).toBeInstanceOf(Date)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("suggested maps low/normal/high to p50/p90/p99 and defaults to normal", async () => {
  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.suggested("low")).toBe("13613")
  expect(result.suggested("normal")).toBe("74042")
  expect(result.suggested()).toBe("74042")
  expect(result.suggested("high")).toBe("228438")
  expect(typeof result.suggested("high")).toBe("string")

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("suggested floors at baseFee", async () => {
  fetchFeeStats.mockResolvedValue({
    baseFee: "100",
    mode: "100",
    percentiles: {
      p10: "50",
      p50: "50",
      p90: "50",
      p95: "50",
      p99: "50",
    },
  } as Stats)

  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.suggested("low")).toBe("100")

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("isSurging is true when mode > baseFee", async () => {
  fetchFeeStats.mockResolvedValue({
    baseFee: "100",
    mode: "5000",
    percentiles: {
      p10: "100",
      p50: "5001",
      p90: "5500",
      p95: "5500",
      p99: "5500",
    },
  } as Stats)

  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.isSurging.value).toBe(true)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("shares an in-flight request and releases subscriptions on disposal", async () => {
  let resolve!: (value: Stats) => void
  fetchFeeStats.mockReturnValueOnce(
    new Promise(done => {
      resolve = done
    }) as Promise<Stats>
  )

  const harness = createStellarTestHarness()
  const first = harness.run(() => useFeeStats())
  const second = harness.run(() => useFeeStats())
  const key = core.feeStatsKey(
    harness.runtime.networkConfig.horizonUrl,
    harness.runtime.networkConfig.network
  )

  expect(fetchFeeStats).toHaveBeenCalledTimes(1)
  expect(harness.runtime.queryStore.getSnapshot(key)?.subscribers).toBe(2)

  resolve({
    baseFee: "100",
    mode: "100",
    percentiles: { p10: "100", p50: "100", p90: "100", p95: "100", p99: "100" },
  })
  await flush()
  expect(first.baseFee.value).toBe("100")
  expect(second.baseFee.value).toBe("100")

  harness.dispose()
  expect(harness.runtime.queryStore.getSnapshot(key)?.subscribers).toBe(0)
  harness.runtime.queryStore.clear()
})

test("handles errors and returns error state", async () => {
  fetchFeeStats.mockRejectedValueOnce(new Error("Horizon unavailable"))

  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeInstanceOf(Error)
  expect(result.baseFee.value).toBe("")
  expect(result.isSurging.value).toBe(false)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("suggested throws when stats have not loaded", async () => {
  fetchFeeStats.mockImplementationOnce(() => new Promise(() => {})) // Never resolves

  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(() => result.suggested("normal")).toThrow("Fee stats have not loaded yet")

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("preserves large stroop values", async () => {
  const huge = "9007199254740993"
  fetchFeeStats.mockResolvedValue({
    baseFee: "100",
    mode: "100",
    percentiles: {
      p10: huge,
      p50: huge,
      p90: huge,
      p95: huge,
      p99: huge,
    },
  } as Stats)

  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(result.percentiles.value.p99).toBe(huge)
  expect(result.suggested("high")).toBe(huge)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("refetch bypasses cache freshness", async () => {
  const harness = createStellarTestHarness()
  const result = harness.run(() => useFeeStats())
  await flush()

  expect(fetchFeeStats).toHaveBeenCalledTimes(1)

  await result.refetch()
  expect(fetchFeeStats).toHaveBeenCalledTimes(2)

  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("watch polls on the interval and stops when the scope is disposed", async () => {
  jest.useFakeTimers()
  // Polling is browser-only; this suite runs in node, so stand in for a window.
  Object.assign(globalThis, { window: globalThis })
  try {
    const harness = createStellarTestHarness()
    harness.run(() => useFeeStats({ watch: true, interval: 1_000 }))
    await flush()
    expect(fetchFeeStats).toHaveBeenCalledTimes(1)

    await jest.advanceTimersByTimeAsync(1_000)
    expect(fetchFeeStats).toHaveBeenCalledTimes(2)

    harness.dispose()
    await jest.advanceTimersByTimeAsync(5_000)
    expect(fetchFeeStats).toHaveBeenCalledTimes(2)
    harness.runtime.queryStore.clear()
  } finally {
    Reflect.deleteProperty(globalThis, "window")
    jest.useRealTimers()
  }
})
