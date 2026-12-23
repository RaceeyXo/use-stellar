import { nextTick, ref } from "vue"
import * as core from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { DEFAULT_RECIPIENT_DEBOUNCE_MS, useResolveRecipient } from "./useResolveRecipient"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  resolveRecipient: jest.fn(),
}))

const resolveRecipient = core.resolveRecipient as jest.MockedFunction<typeof core.resolveRecipient>

const ALICE = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const BOB = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const CONTRACT = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

function answer(destination: string): core.ResolvedRecipient {
  return {
    input: destination,
    kind: "account",
    destination,
    exists: true,
  } as core.ResolvedRecipient
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => {
    resolve = res
  })
  return { promise, resolve }
}

const harnesses: StellarTestHarness[] = []
function harness(): StellarTestHarness {
  const h = createStellarTestHarness({ network: "testnet" })
  harnesses.push(h)
  return h
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

beforeEach(() => {
  jest.useFakeTimers()
  resolveRecipient.mockReset()
})
afterEach(() => {
  for (const h of harnesses.splice(0)) h.dispose()
  jest.useRealTimers()
})

test("is idle without input", () => {
  const result = harness().run(() => useResolveRecipient({ input: ref("") }))

  expect(result.loading.value).toBe(false)
  expect(result.recipient.value).toBeNull()
  expect(result.kind.value).toBeNull()
})

test("detects the kind at once, then resolves once after the delay", async () => {
  resolveRecipient.mockResolvedValue(answer(ALICE))
  const h = harness()
  const result = h.run(() => useResolveRecipient({ input: ALICE }))

  expect(result.kind.value).toBe("account")
  expect(result.loading.value).toBe(true)
  jest.advanceTimersByTime(DEFAULT_RECIPIENT_DEBOUNCE_MS - 1)
  expect(resolveRecipient).not.toHaveBeenCalled()

  jest.advanceTimersByTime(1)
  await flush()
  expect(resolveRecipient).toHaveBeenCalledTimes(1)
  expect(resolveRecipient).toHaveBeenCalledWith(
    h.runtime.networkConfig,
    { input: ALICE },
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  )
  expect(result.recipient.value?.destination).toBe(ALICE)
  expect(result.loading.value).toBe(false)
})

test("waits for typing to stop and resolves only the last input", async () => {
  resolveRecipient.mockResolvedValue(answer(BOB))
  const input = ref("ali")
  harness().run(() => useResolveRecipient({ input }))

  jest.advanceTimersByTime(100)
  input.value = BOB
  await nextTick()
  jest.advanceTimersByTime(DEFAULT_RECIPIENT_DEBOUNCE_MS)
  await flush()

  expect(resolveRecipient).toHaveBeenCalledTimes(1)
  expect(resolveRecipient.mock.calls[0][1]).toEqual({ input: BOB })
})

test("never lets a slow answer for old input replace a newer one", async () => {
  const slow = deferred<core.ResolvedRecipient>()
  const fast = deferred<core.ResolvedRecipient>()
  resolveRecipient.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise)
  const input = ref(ALICE)
  const result = harness().run(() => useResolveRecipient({ input, debounceMs: 50 }))

  jest.advanceTimersByTime(50)
  input.value = BOB
  await nextTick()
  jest.advanceTimersByTime(50)

  fast.resolve(answer(BOB))
  await flush()
  slow.resolve(answer(ALICE))
  await flush()

  expect(resolveRecipient).toHaveBeenCalledTimes(2)
  expect(result.recipient.value?.destination).toBe(BOB)
  expect(result.loading.value).toBe(false)
})

test("clears the previous answer as soon as the input changes", async () => {
  resolveRecipient.mockResolvedValue(answer(ALICE))
  const input = ref(ALICE)
  const result = harness().run(() => useResolveRecipient({ input, debounceMs: 10 }))
  jest.advanceTimersByTime(10)
  await flush()
  expect(result.recipient.value).not.toBeNull()

  input.value = BOB
  await nextTick()
  expect(result.recipient.value).toBeNull()
  expect(result.loading.value).toBe(true)
})

test("reports a contract address with the same error code as React", async () => {
  resolveRecipient.mockRejectedValue(
    core.createStellarError("VALIDATION_ERROR", `${CONTRACT} is a contract address.`)
  )
  const result = harness().run(() => useResolveRecipient({ input: CONTRACT }))

  expect(result.kind.value).toBe("contract")
  jest.advanceTimersByTime(DEFAULT_RECIPIENT_DEBOUNCE_MS)
  await flush()
  expect(result.error.value?.code).toBe("VALIDATION_ERROR")
  expect(result.recipient.value).toBeNull()
})

test("sends nothing when the component unmounts during the delay", async () => {
  const h = harness()
  h.run(() => useResolveRecipient({ input: ALICE }))
  h.dispose()

  jest.advanceTimersByTime(DEFAULT_RECIPIENT_DEBOUNCE_MS)
  await flush()
  expect(resolveRecipient).not.toHaveBeenCalled()
})
