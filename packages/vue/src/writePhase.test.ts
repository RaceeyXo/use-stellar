import type { SubmissionPhase } from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useCreateAccount } from "./useCreateAccount"
import { useManageOffer } from "./useManagerOffer"
import { useLiquidityPoolActions } from "./useLiquidityPool"
import { useSorobanWrite } from "./useSorobanWrite"

/**
 * Every write composable mirrors its action's `onPhase` into `phase`, returns
 * to "idle" after success, failure and reset(), and ignores phases from an
 * operation that reset() or a newer call superseded. Matches the React hooks.
 */
type Runtime = { onPhase?: (phase: SubmissionPhase) => void }
let gates: Array<{ resolve: () => void; reject: (error: unknown) => void }> = []
const runtimes: Runtime[] = []

async function fakeAction(runtime: Runtime) {
  runtimes.push(runtime)
  for (const phase of ["building", "signing", "submitting", "confirming"] as const) {
    runtime.onPhase?.(phase)
    await new Promise<void>((resolve, reject) => gates.push({ resolve, reject }))
  }
  return { hash: "hash", status: "success" as const }
}

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  createAccount: (runtime: Runtime) => fakeAction(runtime),
  createOffer: (runtime: Runtime) => fakeAction(runtime),
  updateOffer: (runtime: Runtime) => fakeAction(runtime),
  cancelOffer: (runtime: Runtime) => fakeAction(runtime),
  depositLiquidity: (runtime: Runtime) => fakeAction(runtime),
  withdrawLiquidity: (runtime: Runtime) => fakeAction(runtime),
  invokeContract: async (runtime: Runtime) => ({ ...(await fakeAction(runtime)), result: 1 }),
  onlineManager: { isOnline: () => true, subscribe: () => () => undefined },
}))

type Composable = { phase: { value: SubmissionPhase }; reset: () => void }
const cases: Array<[string, () => Composable, (c: never) => Promise<unknown>]> = [
  [
    "useCreateAccount",
    useCreateAccount,
    ((c: ReturnType<typeof useCreateAccount>) =>
      c.createAccount({ destination: "G" + "A".repeat(55), startingBalance: "2" })) as never,
  ],
  [
    "useManageOffer",
    useManageOffer,
    ((c: ReturnType<typeof useManageOffer>) => c.cancelOffer("1")) as never,
  ],
  [
    "useLiquidityPoolActions",
    useLiquidityPoolActions,
    ((c: ReturnType<typeof useLiquidityPoolActions>) =>
      c.withdraw({ poolId: "p", amount: "1", minAmountA: "0", minAmountB: "0" })) as never,
  ],
  [
    "useSorobanWrite",
    useSorobanWrite,
    ((c: ReturnType<typeof useSorobanWrite>) =>
      c.invoke({ contractId: "C", method: "m" })) as never,
  ],
]

let harness: StellarTestHarness
beforeEach(() => {
  gates = []
  runtimes.length = 0
  harness = createStellarTestHarness({ network: "testnet" })
})
afterEach(() => harness.dispose())

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe.each(cases)("%s phase", (_name, useComposable, start) => {
  it("follows building → signing → submitting → confirming, then returns to idle", async () => {
    const state = harness.run(() => useComposable())
    expect(state.phase.value).toBe("idle")
    const done = start(state as never).catch(() => undefined)
    await flush()
    const seen: SubmissionPhase[] = [state.phase.value]
    for (let i = 0; i < 3; i++) {
      gates.shift()!.resolve()
      await flush()
      seen.push(state.phase.value)
    }
    expect(seen).toEqual(["building", "signing", "submitting", "confirming"])
    gates.shift()!.resolve()
    await done
    expect(state.phase.value).toBe("idle")
  })

  it("returns to idle when the signature is rejected", async () => {
    const state = harness.run(() => useComposable())
    const done = start(state as never).catch(() => undefined)
    await flush()
    gates.shift()!.resolve()
    await flush()
    expect(state.phase.value).toBe("signing")
    gates.shift()!.reject(new Error("User rejected request"))
    await done
    expect(state.phase.value).toBe("idle")
  })

  it("returns to idle on reset() and ignores the superseded operation's phases", async () => {
    const state = harness.run(() => useComposable())
    void start(state as never).catch(() => undefined)
    await flush()
    expect(state.phase.value).toBe("building")
    state.reset()
    expect(state.phase.value).toBe("idle")
    // The abandoned operation carries on, but may not move the phase.
    runtimes[0].onPhase?.("submitting")
    expect(state.phase.value).toBe("idle")
  })
})
