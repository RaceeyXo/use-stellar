import { act, renderHook } from "@testing-library/react"
import { usePaymentHistory } from "./usePaymentHistory"
import type { NormalizedPayment, UsePaymentsReturn } from "../types"

// #557: the collected list is keyed by the resolved address, network and
// Horizon URL, and refetch / fetchPrev start a clean list.

jest.mock("./usePayments", () => ({ usePayments: jest.fn() }))
jest.mock("../context/StellarProvider", () => ({ useStellarContext: jest.fn() }))

import { usePayments } from "./usePayments"
import { useStellarContext } from "../context/StellarProvider"

/** Testnet-only addresses. */
const ACCOUNT_A = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const ACCOUNT_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

const payment = (id: string, to: string): NormalizedPayment =>
  ({
    id,
    type: "payment",
    from: "GDHHCCQQFR6THLXLZQWVU545C4IN42CZ2A3IPYHYMI4LKELGMWAPP7ZR",
    to,
    amount: "1",
    asset: "XLM",
    direction: "incoming",
    createdAt: "2024-01-01T00:00:00Z",
    transactionHash: id,
  }) as unknown as NormalizedPayment

/** Mutable context: which wallet and network the provider reports. */
const context = {
  network: "testnet" as "testnet" | "futurenet",
  networkConfig: { horizonUrl: "https://horizon-testnet.stellar.org" },
  wallet: { address: ACCOUNT_A as string | null },
}

/** The page the source hook currently serves, per account and network. */
let pages: Record<string, NormalizedPayment[]> = {}
const refetch = jest.fn()
const fetchPrev = jest.fn(async () => {})

function source(): UsePaymentsReturn {
  const list = pages[`${context.network}:${context.wallet.address}`] ?? []
  return {
    payments: list,
    loading: false,
    error: null,
    isStale: false,
    refetch,
    fetchNext: jest.fn(async () => {}),
    fetchPrev,
    hasNext: false,
    hasPrev: true,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  context.network = "testnet"
  context.networkConfig = { horizonUrl: "https://horizon-testnet.stellar.org" }
  context.wallet = { address: ACCOUNT_A }
  pages = {
    [`testnet:${ACCOUNT_A}`]: [payment("a1", ACCOUNT_A), payment("a2", ACCOUNT_A)],
    [`testnet:${ACCOUNT_B}`]: [payment("b1", ACCOUNT_B)],
    [`futurenet:${ACCOUNT_A}`]: [payment("f1", ACCOUNT_A)],
  }
  ;(useStellarContext as jest.Mock).mockImplementation(() => context)
  ;(usePayments as jest.Mock).mockImplementation(source)
})

const ids = (list: NormalizedPayment[]) => list.map(p => p.id)

it("shows only the new account's payments after a wallet switch, on every render", () => {
  const seen: string[][] = []
  const { result, rerender } = renderHook(() => {
    const history = usePaymentHistory({ limit: 2 })
    seen.push(ids(history.payments))
    return history
  })
  expect(ids(result.current.payments)).toEqual(["a1", "a2"])

  context.wallet = { address: ACCOUNT_B }
  seen.length = 0
  rerender()

  expect(ids(result.current.payments)).toEqual(["b1"])
  expect(seen.flat()).not.toContain("a1")
})

it("does the same on a network switch", () => {
  const { result, rerender } = renderHook(() => usePaymentHistory({ limit: 2 }))
  expect(ids(result.current.payments)).toEqual(["a1", "a2"])

  context.network = "futurenet"
  context.networkConfig = { horizonUrl: "https://horizon-futurenet.stellar.org" }
  rerender()

  expect(ids(result.current.payments)).toEqual(["f1"])
})

it("refetch gives no duplicates and keeps the order", () => {
  const { result, rerender } = renderHook(() => usePaymentHistory({ limit: 2 }))

  act(() => result.current.refetch())
  expect(refetch).toHaveBeenCalledTimes(1)
  // The refetched page arrives as a new array with the same records.
  pages[`testnet:${ACCOUNT_A}`] = [payment("a1", ACCOUNT_A), payment("a2", ACCOUNT_A)]
  rerender()

  expect(ids(result.current.payments)).toEqual(["a1", "a2"])
})

it("fetchPrev replaces the list instead of adding to it", async () => {
  const { result, rerender } = renderHook(() => usePaymentHistory({ limit: 2 }))

  await act(async () => {
    await result.current.fetchPrev()
  })
  expect(fetchPrev).toHaveBeenCalledTimes(1)
  pages[`testnet:${ACCOUNT_A}`] = [payment("p1", ACCOUNT_A), payment("p2", ACCOUNT_A)]
  rerender()

  expect(ids(result.current.payments)).toEqual(["p1", "p2"])
})
