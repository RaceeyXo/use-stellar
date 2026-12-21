// packages/core/src/hooks/useOffers.test.tsx

import React from "react"
import { renderHook, act, waitFor } from "@testing-library/react"
import { useOffers } from "./useOffers"
import { StellarProvider } from "../context/StellarProvider"

const TESTNET_ACCOUNT = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

import { getHorizonServer } from "../utils"

const mockCall = jest.fn()
const mockNext = jest.fn()
const mockPrev = jest.fn()
const mockCursor = jest.fn((_cursor: string) => ({ call: mockCall }))
const mockOffers = jest.fn(() => ({
  forAccount: () => ({
    limit: () => ({ order: () => ({ cursor: mockCursor, call: mockCall }) }),
  }),
}))

;(getHorizonServer as jest.Mock).mockReturnValue({ offers: mockOffers })

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <StellarProvider network="testnet">{children}</StellarProvider>
)

describe("useOffers", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("reads an account's open offers with working pagination", async () => {
    mockCall.mockResolvedValueOnce({
      records: [
        {
          id: 100,
          paging_token: "100",
          seller: TESTNET_ACCOUNT,
          amount: "10",
          price: "2",
          price_r: { n: 2, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
        {
          id: 1001,
          seller: TESTNET_ACCOUNT,
          amount: "3",
          price: "2",
          price_r: { n: 2, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
      ],
      next: mockNext,
      prev: mockPrev,
    })

    mockCall.mockResolvedValueOnce({
      records: [
        {
          id: 101,
          seller: TESTNET_ACCOUNT,
          amount: "5",
          price: "1",
          price_r: { n: 1, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
        {
          id: 102,
          seller: TESTNET_ACCOUNT,
          amount: "4",
          price: "1",
          price_r: { n: 1, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
      ],
      next: mockNext,
      prev: mockPrev,
    })

    const { result } = renderHook(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.offers.length).toBe(1)
    expect(result.current.offers[0].id).toBe("100")
    expect(result.current.hasNext).toBe(true)
    expect(result.current.hasPrev).toBe(false)

    await act(async () => {
      await result.current.fetchNext()
    })

    expect(result.current.offers).toHaveLength(1)
    expect(result.current.offers[0].id).toBe("101")
    expect(result.current.hasNext).toBe(true)
    expect(result.current.hasPrev).toBe(true)
    // The first page hid offer 1001; the next page starts after offer 100,
    // the last one shown, so 1001 is not skipped.
    expect(mockCursor).toHaveBeenCalledWith("100")
    expect(mockNext).not.toHaveBeenCalled()
  })

  it("sets hasNext=false when exactly limit records are returned", async () => {
    mockCall.mockResolvedValueOnce({
      records: [
        {
          id: 100,
          seller: TESTNET_ACCOUNT,
          amount: "10",
          price: "2",
          price_r: { n: 2, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
      ],
      next: mockNext,
      prev: mockPrev,
    })

    const { result } = renderHook(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.offers).toHaveLength(1)
    expect(result.current.hasNext).toBe(false)
    expect(result.current.hasPrev).toBe(false)
  })

  it("sets hasNext=true and exposes only limit records when limit+1 are returned", async () => {
    mockCall.mockResolvedValueOnce({
      records: [
        {
          id: 100,
          seller: TESTNET_ACCOUNT,
          amount: "10",
          price: "2",
          price_r: { n: 2, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
        {
          id: 101,
          seller: TESTNET_ACCOUNT,
          amount: "5",
          price: "1",
          price_r: { n: 1, d: 1 },
          selling: { asset_type: "native" },
          buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
        },
      ],
      next: mockNext,
      prev: mockPrev,
    })

    const { result } = renderHook(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.offers).toHaveLength(1)
    expect(result.current.offers[0].id).toBe("100")
    expect(result.current.hasNext).toBe(true)
    expect(result.current.hasPrev).toBe(false)
  })

  const offer = (id: number) => ({
    id,
    seller: TESTNET_ACCOUNT,
    amount: "1",
    price: "1",
    price_r: { n: 1, d: 1 },
    selling: { asset_type: "native" },
    buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GABC" },
  })

  it("goes back a page with fetchPrev", async () => {
    mockCall.mockResolvedValueOnce({ records: [offer(100)], next: mockNext, prev: mockPrev })
    mockNext.mockResolvedValueOnce({ records: [offer(101)], next: mockNext, prev: mockPrev })
    mockPrev.mockResolvedValueOnce({ records: [offer(100)], next: mockNext, prev: mockPrev })

    const { result } = renderHook(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => {
      await result.current.fetchNext()
    })
    expect(result.current.offers[0].id).toBe("101")
    expect(result.current.hasPrev).toBe(true)

    await act(async () => {
      await result.current.fetchPrev()
    })
    expect(result.current.offers[0].id).toBe("100")
    expect(mockPrev).toHaveBeenCalledTimes(1)
  })

  it("clears the page and surfaces the error when a page request fails", async () => {
    mockCall.mockResolvedValueOnce({ records: [offer(100)], next: mockNext, prev: mockPrev })
    mockNext.mockRejectedValueOnce({ response: { status: 404, data: {} } })

    const { result } = renderHook(() => useOffers({ address: TESTNET_ACCOUNT, limit: 1 }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.offers).toHaveLength(1))
    await act(async () => {
      await result.current.fetchNext()
    })

    expect(result.current.error?.code).toBe("ACCOUNT_NOT_FOUND")
    expect(result.current.offers).toEqual([])
    expect(result.current.loading).toBe(false)
  })
})
