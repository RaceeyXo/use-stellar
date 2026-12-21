import { act, renderHook, waitFor } from "@testing-library/react"
import React from "react"
import { StellarProvider, useStellarContext } from "../context/StellarProvider"
import { claimableBalanceKey } from "../cache/keys"
import { useClaimableBalance } from "./useClaimableBalance"

const ADDR_A = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const ADDR_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

/** In-memory Horizon `/claimable_balances`: sorted by paging token, exclusive cursor. */
const balances: Record<string, Array<Record<string, unknown>>> = {}
let failNext = false
let gate: Promise<void> | null = null

function makeRecords(owner: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${owner.slice(0, 4)}-${String(i).padStart(3, "0")}`,
    paging_token: String(i).padStart(6, "0"),
    asset: "native",
    amount: "1.0000000",
    claimants: [{ destination: owner, predicate: { unconditional: true } }],
  }))
}

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: () => ({
    claimableBalances: () => ({
      claimant: (address: string) => {
        const state: { limit?: number; order?: string; cursor?: string } = {}
        const chain = {
          limit: (v: number) => ((state.limit = v), chain),
          order: (v: string) => ((state.order = v), chain),
          cursor: (v: string) => ((state.cursor = v), chain),
          call: async () => {
            if (gate) await gate
            if (failNext) {
              failNext = false
              throw new Error("Network Error")
            }
            const desc = state.order === "desc"
            const all = balances[address] ?? []
            const sorted = desc ? [...all].reverse() : all
            const after = state.cursor
              ? sorted.filter(r =>
                  desc
                    ? (r.paging_token as string) < state.cursor!
                    : (r.paging_token as string) > state.cursor!
                )
              : sorted
            return { records: after.slice(0, state.limit ?? 10) }
          },
        }
        return chain
      },
    }),
  }),
}))

function wrapper({ children }: { children: React.ReactNode }) {
  return <StellarProvider network="testnet">{children}</StellarProvider>
}

const ids = (list: Array<{ id: string }>) => list.map(item => item.id)

beforeEach(() => {
  balances[ADDR_A] = makeRecords(ADDR_A, 25)
  balances[ADDR_B] = makeRecords(ADDR_B, 3)
  failNext = false
  gate = null
})

it("pages through 25 balances with fetchNext and back with fetchPrev", async () => {
  const { result } = renderHook(() => useClaimableBalance({ address: ADDR_A, limit: 10 }), {
    wrapper,
  })
  await waitFor(() => expect(result.current.balances).toHaveLength(10))
  const seen = [...ids(result.current.balances)]
  expect(result.current.hasPrev).toBe(false)

  await act(() => result.current.fetchNext())
  seen.push(...ids(result.current.balances))
  await act(() => result.current.fetchNext())
  seen.push(...ids(result.current.balances))

  expect(seen).toEqual(ids(balances[ADDR_A] as Array<{ id: string }>))
  expect(result.current.balances).toHaveLength(5)
  expect(result.current.hasNext).toBe(false)
  expect(result.current.hasPrev).toBe(true)

  await act(() => result.current.fetchPrev())
  expect(ids(result.current.balances)).toEqual(seen.slice(10, 20))
  await act(() => result.current.fetchPrev())
  expect(ids(result.current.balances)).toEqual(seen.slice(0, 10))
  expect(result.current.hasPrev).toBe(false)
})

it("keeps the current page on screen while the next one loads", async () => {
  const { result } = renderHook(() => useClaimableBalance({ address: ADDR_A, limit: 10 }), {
    wrapper,
  })
  await waitFor(() => expect(result.current.balances).toHaveLength(10))
  const first = ids(result.current.balances)

  let release: () => void = () => {}
  gate = new Promise(resolve => (release = resolve))
  let navigation: Promise<void> = Promise.resolve()
  act(() => {
    navigation = result.current.fetchNext()
  })
  expect(result.current.loading).toBe(true)
  expect(ids(result.current.balances)).toEqual(first)

  gate = null
  await act(async () => {
    release()
    await navigation
  })
  expect(result.current.loading).toBe(false)
  expect(result.current.balances[0].id).toBe("GDWT-010")
})

it("goes back to page one of the new address on a switch, without showing the old page", async () => {
  const seenWhileSwitching: string[][] = []
  const { result, rerender } = renderHook(
    ({ address }) => {
      const value = useClaimableBalance({ address, limit: 10 })
      if (address === ADDR_B) seenWhileSwitching.push(ids(value.balances))
      return value
    },
    { wrapper, initialProps: { address: ADDR_A } }
  )
  await waitFor(() => expect(result.current.balances).toHaveLength(10))
  await act(() => result.current.fetchNext())
  expect(result.current.balances[0].id).toBe("GDWT-010")

  rerender({ address: ADDR_B })
  await waitFor(() => expect(result.current.balances).toHaveLength(3))
  expect(result.current.hasPrev).toBe(false)
  expect(seenWhileSwitching.flat().every(id => id.startsWith("GBBD"))).toBe(true)
})

it("marks the page on screen stale when the account's claimable balances are invalidated", async () => {
  const { result } = renderHook(
    () => ({
      hook: useClaimableBalance({ address: ADDR_A, limit: 10 }),
      store: useStellarContext().queryStore,
    }),
    { wrapper }
  )
  await waitFor(() => expect(result.current.hook.balances).toHaveLength(10))
  await act(() => result.current.hook.fetchNext())
  const base = claimableBalanceKey("https://horizon-testnet.stellar.org", "testnet", ADDR_A)
  const currentPage = [...base, 10, "next", "000009"]
  expect(result.current.store.isFresh(currentPage)).toBe(true)

  // The prefix used by writes covers every page of this account, and no other.
  const other = [
    ...claimableBalanceKey("https://horizon-testnet.stellar.org", "testnet", ADDR_B),
    10,
    "next",
    "",
  ]
  result.current.store.setData(other, {
    balances: [],
    hasNext: false,
    hasPrev: false,
    nextCursor: null,
    prevCursor: null,
  })
  act(() => result.current.store.invalidatePrefix(base))
  expect(result.current.store.isFresh(currentPage)).toBe(false)
  expect(result.current.store.isFresh(other)).toBe(true)

  // A refetch reloads the same page, not page one.
  balances[ADDR_A] = (balances[ADDR_A] as Array<{ id: string }>).filter(
    b => b.id !== "GDWT-010"
  ) as Array<Record<string, unknown>>
  act(() => result.current.hook.refetch())
  await waitFor(() => expect(result.current.hook.balances[0].id).toBe("GDWT-011"))
})

it("keeps the current page and reports the error when moving pages fails", async () => {
  const { result } = renderHook(() => useClaimableBalance({ address: ADDR_A, limit: 10 }), {
    wrapper,
  })
  await waitFor(() => expect(result.current.balances).toHaveLength(10))
  const first = ids(result.current.balances)

  failNext = true
  await act(() => result.current.fetchNext())
  expect(ids(result.current.balances)).toEqual(first)
  expect(result.current.error?.code).toBe("NETWORK_ERROR")
  expect(result.current.isStale).toBe(true)
  expect(result.current.loading).toBe(false)

  // Trying again succeeds and clears the error.
  await act(() => result.current.fetchNext())
  expect(result.current.error).toBeNull()
  expect(result.current.balances[0].id).toBe("GDWT-010")
})
