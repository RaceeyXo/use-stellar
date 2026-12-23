import { renderHook, waitFor, act } from "@testing-library/react"
import React from "react"
import { StellarProvider } from "../context/StellarProvider"
import { useSep38Quote } from "./useSep38Quote"
import { fetchAnchorInfo } from "../queries/anchor"
import type { AnchorInfo, UseSep38QuoteOptions } from "../types"

jest.mock("../queries/anchor", () => ({ fetchAnchorInfo: jest.fn() }))

const ISSUER = "GBBRWRG6CSZQZ3ZIMMC3ZKS6PXU4KGY3BZOCP6TORZJBQ6JVQM4N35KN"
const QUOTE_SERVER = "https://testanchor.example.org/sep38"
const HOME_DOMAIN = "testanchor.example.org"

const anchor = (quoteServer: string | null): AnchorInfo => ({
  homeDomain: HOME_DOMAIN,
  signingKey: null,
  webAuthEndpoint: null,
  transferServer: null,
  transferServerSep24: null,
  kycServer: null,
  quoteServer,
  currencies: [],
  raw: {},
})

const options: UseSep38QuoteOptions = {
  homeDomain: HOME_DOMAIN,
  sellAsset: "iso4217:USD",
  buyAsset: `stellar:TEST:${ISSUER}`,
  sellAmount: "100",
}

const fetchMock = jest.fn()
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

function Provider({ children }: { children: React.ReactNode }) {
  return <StellarProvider network="testnet">{children}</StellarProvider>
}

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
  ;(fetchAnchorInfo as jest.Mock).mockResolvedValue(anchor(QUOTE_SERVER))
})

test("an indicative price is fetched once and shared between components", async () => {
  fetchMock.mockResolvedValue(
    ok({ price: "1.02", total_price: "1.03", sell_amount: "100", buy_amount: "97.08" })
  )

  const { result } = renderHook(() => [useSep38Quote(options), useSep38Quote(options)] as const, {
    wrapper: Provider,
  })

  await waitFor(() => expect(result.current[0].quote).not.toBeNull())
  expect(result.current[0].quote).toMatchObject({
    type: "indicative",
    price: "1.02",
    buyAmount: "97.08",
  })
  expect(result.current[1].quote).toEqual(result.current[0].quote)
  expect(result.current[0].expired).toBe(false)
  expect(result.current[0].expiresAt).toBeNull()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test("a firm quote exposes expiresAt, and expired turns true when the time passes", async () => {
  const expiresAt = new Date(Date.now() + 300)
  fetchMock.mockResolvedValue(
    ok({
      id: "quote-1",
      expires_at: expiresAt.toISOString(),
      price: "1.02",
      total_price: "1.03",
      sell_amount: "100",
      buy_amount: "97.08",
    })
  )

  const { result } = renderHook(
    () => useSep38Quote({ ...options, type: "firm", token: "jwt-token" }),
    { wrapper: Provider }
  )

  await waitFor(() => expect(result.current.quote?.id).toBe("quote-1"))
  expect(result.current.expiresAt).toEqual(expiresAt)
  expect(result.current.expired).toBe(false)

  await waitFor(() => expect(result.current.expired).toBe(true), { timeout: 2000 })
  // No new quote is requested on its own.
  expect(fetchMock).toHaveBeenCalledTimes(1)

  act(() => result.current.refetch())
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
})

test("a firm quote without a token gives a clear error", async () => {
  const { result } = renderHook(() => useSep38Quote({ ...options, type: "firm" }), {
    wrapper: Provider,
  })

  await waitFor(() => expect(result.current.error).not.toBeNull())
  expect(result.current.error?.message).toMatch(/firm quote needs a SEP-10 token/)
  expect(result.current.quote).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

test("an anchor without a quote server gives a clear error", async () => {
  ;(fetchAnchorInfo as jest.Mock).mockResolvedValue(anchor(null))
  const { result } = renderHook(() => useSep38Quote(options), { wrapper: Provider })

  await waitFor(() => expect(result.current.error).not.toBeNull())
  expect(result.current.error?.code).toBe("VALIDATION_ERROR")
  expect(result.current.error?.message).toMatch(/ANCHOR_QUOTE_SERVER/)
  expect(fetchMock).not.toHaveBeenCalled()
})

test("enabled: false sends nothing", async () => {
  const { result } = renderHook(() => useSep38Quote({ ...options, enabled: false }), {
    wrapper: Provider,
  })
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.quote).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})
