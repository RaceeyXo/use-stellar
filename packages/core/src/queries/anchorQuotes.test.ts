import { fetchSep38Quote, sep10Subject } from "./anchorQuotes"
import { anchorQuoteKey } from "../cache/keys"

const ISSUER = "GBBRWRG6CSZQZ3ZIMMC3ZKS6PXU4KGY3BZOCP6TORZJBQ6JVQM4N35KN"
const QUOTE_SERVER = "https://testanchor.example.org/sep38"
const request = {
  sellAsset: "iso4217:USD",
  buyAsset: `stellar:TEST:${ISSUER}`,
  sellAmount: "100",
}

const fetchMock = jest.fn()
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const fail = (status: number, body: unknown = {}) => ({ ok: false, status, json: async () => body })

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
})

test("an indicative price is a GET /price with amounts kept as strings", async () => {
  fetchMock.mockResolvedValue(
    ok({
      total_price: "1.0300000",
      price: "1.0200000",
      sell_amount: "100",
      buy_amount: "97.0873786",
      fee: { total: "1.00", asset: "iso4217:USD" },
    })
  )

  const quote = await fetchSep38Quote({ quoteServer: QUOTE_SERVER, type: "indicative", request })

  const [url, init] = fetchMock.mock.calls[0]
  const parsed = new URL(url)
  expect(parsed.origin + parsed.pathname).toBe(`${QUOTE_SERVER}/price`)
  expect(parsed.searchParams.get("sell_asset")).toBe("iso4217:USD")
  expect(parsed.searchParams.get("buy_asset")).toBe(request.buyAsset)
  expect(parsed.searchParams.get("sell_amount")).toBe("100")
  expect(parsed.searchParams.get("context")).toBe("sep6")
  expect(init.headers.Authorization).toBeUndefined()
  expect(quote).toEqual({
    type: "indicative",
    id: null,
    price: "1.0200000",
    totalPrice: "1.0300000",
    sellAsset: "iso4217:USD",
    sellAmount: "100",
    buyAsset: request.buyAsset,
    buyAmount: "97.0873786",
    fee: { total: "1.00", asset: "iso4217:USD" },
    expiresAt: null,
  })
})

test("a firm quote is a POST /quote with the SEP-10 token", async () => {
  const expiresAt = "2030-01-01T00:00:00Z"
  fetchMock.mockResolvedValue(
    ok({
      id: "quote-1",
      expires_at: expiresAt,
      total_price: "1.03",
      price: "1.02",
      sell_asset: "iso4217:USD",
      sell_amount: "100",
      buy_asset: request.buyAsset,
      buy_amount: "97.08",
      fee: { total: "1.00", asset: "iso4217:USD" },
    })
  )

  const quote = await fetchSep38Quote({
    quoteServer: `${QUOTE_SERVER}/`,
    type: "firm",
    request: { ...request, context: "sep24" },
    token: "jwt-token",
  })

  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe(`${QUOTE_SERVER}/quote`)
  expect(init.method).toBe("POST")
  expect(init.headers.Authorization).toBe("Bearer jwt-token")
  expect(JSON.parse(init.body)).toEqual({
    sell_asset: "iso4217:USD",
    buy_asset: request.buyAsset,
    sell_amount: "100",
    context: "sep24",
  })
  expect(quote.id).toBe("quote-1")
  expect(quote.expiresAt).toEqual(new Date(expiresAt))
  expect(quote.buyAmount).toBe("97.08")
})

test("a firm quote without a token gives a clear error and sends nothing", async () => {
  await expect(
    fetchSep38Quote({ quoteServer: QUOTE_SERVER, type: "firm", request })
  ).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/firm quote needs a SEP-10 token/),
  })
  expect(fetchMock).not.toHaveBeenCalled()
})

test("an anchor without a quote server gives a clear error", async () => {
  await expect(
    fetchSep38Quote({ quoteServer: null, type: "indicative", request })
  ).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/ANCHOR_QUOTE_SERVER/),
  })
  expect(fetchMock).not.toHaveBeenCalled()
})

test("exactly one amount is required", async () => {
  for (const amounts of [{ sellAmount: undefined }, { buyAmount: "5" }]) {
    await expect(
      fetchSep38Quote({
        quoteServer: QUOTE_SERVER,
        type: "indicative",
        request: { ...request, ...amounts },
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("anchor errors keep the status and message", async () => {
  fetchMock.mockResolvedValueOnce(fail(400, { error: "unsupported asset pair" }))
  await expect(
    fetchSep38Quote({ quoteServer: QUOTE_SERVER, type: "indicative", request })
  ).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: "The quote server responded 400: unsupported asset pair",
  })
  fetchMock.mockResolvedValueOnce(fail(429))
  await expect(
    fetchSep38Quote({ quoteServer: QUOTE_SERVER, type: "indicative", request })
  ).rejects.toMatchObject({ code: "RATE_LIMITED", raw: { response: { status: 429 } } })
})

test("sep10Subject reads the token's account, never failing on bad input", () => {
  const payload = btoa(JSON.stringify({ sub: ISSUER })).replace(/=+$/, "")
  expect(sep10Subject(`h.${payload}.s`)).toBe(ISSUER)
  expect(sep10Subject("not-a-jwt")).toBeUndefined()
})

test("the cache key holds every dimension of the request", () => {
  expect(
    anchorQuoteKey(QUOTE_SERVER, "firm", "a", "b", "1", undefined, "sep6", "", ISSUER)
  ).toEqual(["anchorQuote", QUOTE_SERVER, "firm", "a", "b", "1", "", "sep6", "", ISSUER])
})
