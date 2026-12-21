import { act, renderHook } from "@testing-library/react"
import type { SubmissionPhase } from "../types"
import { useCreateAccount } from "./useCreateAccount"
import { useManageOffer } from "./useManagerOffer"
import { useLiquidityPoolActions } from "./useLiquidityPoolActions"
import { useSorobanWrite } from "./useSorobanWrite"

/**
 * Every write hook mirrors its action's `onPhase` into `phase`, and returns to
 * "idle" after success, failure, and reset(). The actions are replaced by a
 * scripted fake: it reports a phase, then waits for the test to continue.
 */
type Runtime = { onPhase?: (phase: SubmissionPhase) => void }

function deferred() {
  let resolve: () => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
let gates: Array<ReturnType<typeof deferred>> = []

async function fakeAction(runtime: Runtime) {
  for (const phase of ["building", "signing", "submitting", "confirming"] as const) {
    runtime.onPhase?.(phase)
    const gate = deferred()
    gates.push(gate)
    await gate.promise
  }
  return { hash: "hash", status: "success" as const }
}

jest.mock("../actions/createAccount", () => ({
  createAccount: (runtime: Runtime) => fakeAction(runtime),
}))
jest.mock("../actions/manageOffer", () => ({
  createOffer: (runtime: Runtime) => fakeAction(runtime),
  updateOffer: (runtime: Runtime) => fakeAction(runtime),
  cancelOffer: (runtime: Runtime) => fakeAction(runtime),
}))
jest.mock("../actions/liquidityPool", () => ({
  depositLiquidity: (runtime: Runtime) => fakeAction(runtime),
  withdrawLiquidity: (runtime: Runtime) => fakeAction(runtime),
  isLiquidityPoolSubmissionFailure: () => false,
}))
jest.mock("../actions/sorobanWrite", () => ({
  invokeContract: async (runtime: Runtime) => ({ ...(await fakeAction(runtime)), result: 1 }),
}))
jest.mock("../utils", () => ({ ...jest.requireActual("../utils"), isBrowser: () => true }))
jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
    wallet: { connected: true, address: "GABC", wallet: "freighter" },
    queryStore: { invalidate: jest.fn() },
  }),
}))

const hooks: Array<
  [string, () => { phase: SubmissionPhase; reset: () => void }, (h: never) => Promise<unknown>]
> = [
  [
    "useCreateAccount",
    useCreateAccount,
    (h: ReturnType<typeof useCreateAccount>) =>
      h.createAccount({ destination: "GDEST", startingBalance: "2" }),
  ],
  ["useManageOffer", useManageOffer, (h: ReturnType<typeof useManageOffer>) => h.cancelOffer("1")],
  [
    "useLiquidityPoolActions",
    useLiquidityPoolActions,
    (h: ReturnType<typeof useLiquidityPoolActions>) =>
      h.withdraw({ poolId: "p", amount: "1", minAmountA: "0", minAmountB: "0" }),
  ],
  [
    "useSorobanWrite",
    useSorobanWrite,
    (h: ReturnType<typeof useSorobanWrite>) => h.invoke({ contractId: "C", method: "m" }),
  ],
] as never

beforeEach(() => {
  gates = []
})

async function advance() {
  await act(async () => {
    gates.shift()?.resolve()
    await Promise.resolve()
  })
}

describe.each(hooks)("%s phase", (_name, useHook, start) => {
  it("follows building → signing → submitting → confirming, then returns to idle", async () => {
    const { result } = renderHook(() => useHook())
    expect(result.current.phase).toBe("idle")
    let done: Promise<unknown> = Promise.resolve()
    act(() => {
      done = start(result.current as never).catch(() => undefined)
    })
    const seen: SubmissionPhase[] = [result.current.phase]
    for (let i = 0; i < 3; i++) {
      await advance()
      seen.push(result.current.phase)
    }
    expect(seen).toEqual(["building", "signing", "submitting", "confirming"])
    await advance()
    await act(() => done)
    expect(result.current.phase).toBe("idle")
  })

  it("returns to idle when the signature is rejected", async () => {
    const { result } = renderHook(() => useHook())
    let done: Promise<unknown> = Promise.resolve()
    act(() => {
      done = start(result.current as never).catch(() => undefined)
    })
    await advance()
    expect(result.current.phase).toBe("signing")
    await act(async () => {
      gates.shift()?.reject(new Error("User rejected request"))
      await done
    })
    expect(result.current.phase).toBe("idle")
  })

  it("returns to idle on reset() and ignores the abandoned operation's phases", async () => {
    const { result } = renderHook(() => useHook())
    act(() => {
      void start(result.current as never).catch(() => undefined)
    })
    expect(result.current.phase).toBe("building")
    act(() => result.current.reset())
    expect(result.current.phase).toBe("idle")
    // The abandoned operation carries on, but may not move the phase.
    await advance()
    expect(result.current.phase).toBe("idle")
  })
})
