import { createPaymentStream } from "./paymentStream"
import { getHorizonServer } from "../utils"
import type { NetworkConfig } from "../types"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

const ADDRESS = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const networkConfig = {
  network: "testnet",
  networkPassphrase: "Test SDF Network ; September 2015",
  horizonUrl: "https://horizon-testnet.stellar.org",
} as NetworkConfig

/** Stands in for `react-native-sse`'s EventSource. */
class FakeEventSource {
  static instances: FakeEventSource[] = []
  listeners = new Map<string, ((event: { data?: string | null }) => void)[]>()
  closed = false
  constructor(
    public url: string,
    public init?: Record<string, unknown>
  ) {
    FakeEventSource.instances.push(this)
  }
  addEventListener(type: string, listener: (event: { data?: string | null }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  dispatch(type: string, data?: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data })
  }
  close() {
    this.closed = true
  }
}

const payment = {
  id: "op-1",
  paging_token: "12345-1",
  type: "payment",
  transaction_hash: "abc",
  created_at: "2026-12-24T00:00:00Z",
  from: "GBX3LOTRC2J5MNDCP7APFAB7AI4WYVWBHLXOMBC4RDD2YTHGPEEES5UC",
  to: ADDRESS,
  asset_type: "native",
  amount: "5.0000000",
}

describe("payment stream on React Native (#739)", () => {
  const originalProduct = Object.getOwnPropertyDescriptor(navigator, "product")
  beforeEach(() => {
    jest.useFakeTimers()
    FakeEventSource.instances = []
    Object.defineProperty(navigator, "product", { value: "ReactNative", configurable: true })
    ;(globalThis as { EventSource?: unknown }).EventSource = FakeEventSource
  })
  afterEach(() => {
    jest.useRealTimers()
    delete (globalThis as { EventSource?: unknown }).EventSource
    if (originalProduct) Object.defineProperty(navigator, "product", originalProduct)
    else delete (navigator as { product?: string }).product
  })

  it("streams through the global EventSource, not the SDK's fetch-based one", () => {
    const stream = createPaymentStream({ networkConfig, address: ADDRESS })
    stream.start()

    expect(getHorizonServer).not.toHaveBeenCalled()
    const [source] = FakeEventSource.instances
    expect(source.url).toBe(
      `https://horizon-testnet.stellar.org/accounts/${ADDRESS}/payments?cursor=now`
    )
    expect(source.init).toEqual({ headers: { Accept: "text/event-stream" } })

    source.dispatch("message", JSON.stringify(payment))
    expect(stream.getSnapshot()).toMatchObject({
      connected: true,
      cursor: "12345-1",
      payments: [expect.objectContaining({ id: "op-1", amount: "5.0000000" })],
    })

    stream.close()
    expect(source.closed).toBe(true)
  })

  it("reconnects from the last cursor when Horizon closes the stream, not on a local close", () => {
    const stream = createPaymentStream({ networkConfig, address: ADDRESS })
    stream.start()
    const [first] = FakeEventSource.instances
    first.dispatch("message", JSON.stringify(payment))
    // react-native-sse's own close (no data, e.g. the app went to the background) is not a drop.
    first.dispatch("close")
    expect(stream.getSnapshot().error).toBeNull()
    // Horizon's "byebye" is.
    first.dispatch("close", JSON.stringify("byebye"))

    expect(first.closed).toBe(true)
    expect(stream.getSnapshot()).toMatchObject({
      connected: false,
      error: { code: "NETWORK_ERROR" },
    })

    jest.runOnlyPendingTimers()
    const second = FakeEventSource.instances[1]
    expect(second.url).toContain("cursor=12345-1")
    stream.close()
  })

  it("ignores frames that are not payment records", () => {
    const stream = createPaymentStream({ networkConfig, address: ADDRESS })
    stream.start()
    const [source] = FakeEventSource.instances
    source.dispatch("message", JSON.stringify("hello"))
    source.dispatch("message", "")
    expect(stream.getSnapshot().payments).toEqual([])
    stream.close()
  })

  it("keeps the SDK stream on the web", () => {
    Object.defineProperty(navigator, "product", { value: "Gecko", configurable: true })
    const close = jest.fn()
    const builder = {
      forAccount: () => builder,
      cursor: () => builder,
      stream: jest.fn(() => close),
    }
    ;(getHorizonServer as jest.Mock).mockReturnValue({ payments: () => builder })

    const stream = createPaymentStream({ networkConfig, address: ADDRESS })
    stream.start()
    expect(builder.stream).toHaveBeenCalled()
    expect(FakeEventSource.instances).toHaveLength(0)
    stream.close()
    expect(close).toHaveBeenCalled()
  })
})
