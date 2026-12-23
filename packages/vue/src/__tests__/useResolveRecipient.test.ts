import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { nextTick, ref } from "vue"
import { createStellarTestHarness } from "../test/harness"

vi.mock("use-stellar/core", async () => {
  const actual = await vi.importActual<typeof import("use-stellar/core")>("use-stellar/core")
  return {
    ...actual,
    resolveRecipient: vi.fn(),
    detectRecipientKind: (input: string) => (input.startsWith("G") ? "account" : "federation"),
  }
})

import { resolveRecipient } from "use-stellar/core"
import { useResolveRecipient } from "../useResolveRecipient"

describe("useResolveRecipient (vue)", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("ignores a slow answer for old input", async () => {
    const harness = createStellarTestHarness({ network: "testnet" })
    const input = ref("alice*example.com")
    let api: ReturnType<typeof useResolveRecipient> | undefined
    harness.runInScope(() => {
      api = useResolveRecipient({ input, debounceMs: 300 })
    })

    let resolveFirst!: (v: any) => void
    let resolveSecond!: (v: any) => void
    ;(resolveRecipient as any)
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r }))

    // first request
    await vi.advanceTimersByTimeAsync(300)
    // change input before first resolves
    input.value = "bob*example.com"
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)

    // resolve old request late
    resolveFirst({ destination: "GOLD", memo: null })
    await Promise.resolve()
    await nextTick()

    // latest request resolves
    resolveSecond({ destination: "GNEW", memo: null })
    await Promise.resolve()
    await nextTick()

    expect(api!.recipient.value?.destination).toBe("GNEW")
    harness.dispose()
  })
})
