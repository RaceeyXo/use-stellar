import { ref } from "vue"
import * as core from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useOrderBook } from "./useOrderBook"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchOrderBook: jest.fn(),
}))

const fetchOrderBook = core.fetchOrderBook as jest.MockedFunction<typeof core.fetchOrderBook>
const USDC = { code: "USDC", issuer: "GDHHCCQQFR6THLXLZQWVU545C4IN42CZ2A3IPYHYMI4LKELGMWAPP7ZR" }
const BOOK = {
  bids: [],
  asks: [],
  spread: null,
  midPrice: null,
  lastUpdated: 0,
} as unknown as core.OrderBookResult

let harness: StellarTestHarness
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

beforeAll(() => {
  // Vue's tests run in Node, where focus never changes; act like a native app.
  core.focusManager.setPlatform("native")
})
beforeEach(() => {
  jest.useFakeTimers()
  fetchOrderBook.mockReset().mockResolvedValue(BOOK)
  ;(globalThis as { window?: unknown }).window = globalThis
  harness = createStellarTestHarness({ network: "testnet" })
})
afterEach(() => {
  harness.dispose()
  harness.runtime.queryStore.clear()
  core.focusManager.setFocused(true)
  delete (globalThis as { window?: unknown }).window
  jest.useRealTimers()
})

async function tick(ms: number) {
  jest.advanceTimersByTime(ms)
  await flush()
}

test("polls while watching, pauses while hidden, and refreshes once on focus", async () => {
  harness.run(() => useOrderBook({ selling: "XLM", buying: USDC, watch: true, interval: 1000 }))
  await flush()
  expect(fetchOrderBook).toHaveBeenCalledTimes(1)
  await tick(1000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)

  core.focusManager.setFocused(false)
  await tick(10_000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)

  core.focusManager.setFocused(true)
  await flush()
  expect(fetchOrderBook).toHaveBeenCalledTimes(3)
  await tick(1000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(4)
})

test.each([0, Number.NaN])("uses the default interval for interval %p", async interval => {
  harness.run(() => useOrderBook({ selling: "XLM", buying: USDC, watch: true, interval }))
  await flush()
  await tick(core.DEFAULT_POLL_INTERVAL - 1)
  expect(fetchOrderBook).toHaveBeenCalledTimes(1)
  await tick(1)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)
})

test("starts and stops with the watch option, and clears its timer on dispose", async () => {
  const watching = ref(false)
  harness.run(() => useOrderBook({ selling: "XLM", buying: USDC, watch: watching, interval: 1000 }))
  await flush()
  await tick(3000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(1)

  watching.value = true
  await flush()
  await tick(1000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)

  harness.dispose()
  await tick(5000)
  core.focusManager.setFocused(false)
  core.focusManager.setFocused(true)
  await flush()
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)
  // Clearing the cache drops its garbage-collection timers; no poll timer is left.
  harness.runtime.queryStore.clear()
  expect(jest.getTimerCount()).toBe(0)
})

test("starts no new request while one is still in flight", async () => {
  harness.run(() => useOrderBook({ selling: "XLM", buying: USDC, watch: true, interval: 1000 }))
  await flush()
  fetchOrderBook.mockReturnValue(new Promise(() => {}))
  await tick(1000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)
  await tick(5000)
  expect(fetchOrderBook).toHaveBeenCalledTimes(2)
})
