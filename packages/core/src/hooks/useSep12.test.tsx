import { renderHook, waitFor, act } from "@testing-library/react"
import React from "react"
import { StellarProvider, useStellarContext } from "../context/StellarProvider"
import { useSep12 } from "./useSep12"
import { fetchAnchorInfo } from "../queries/anchor"
import type { AnchorInfo, WalletState } from "../types"

jest.mock("../queries/anchor", () => ({ fetchAnchorInfo: jest.fn() }))

const ACCOUNT = "GB65ETJ2LKSZSZGI5U7P2HU55VRTWHBIPRRJUF5VJPOJERCKIOTBHTQD"
const HOME_DOMAIN = "testanchor.example.org"
const KYC_SERVER = "https://testanchor.example.org/kyc"
// Invented customer data.
const SECRET_NAME = "Invented-Customer-Name"
const SECRET_ID_NUMBER = "INVENTED-ID-0042"

const anchor = (kycServer: string | null): AnchorInfo => ({
  homeDomain: HOME_DOMAIN,
  signingKey: null,
  webAuthEndpoint: null,
  transferServer: null,
  transferServerSep24: null,
  kycServer,
  quoteServer: null,
  currencies: [],
  raw: {},
})

const WALLET: WalletState = {
  connected: true,
  connecting: false,
  address: ACCOUNT,
  network: "testnet",
  wallet: "freighter",
  error: null,
  walletNetwork: "testnet",
  walletName: "Freighter",
}

const fetchMock = jest.fn()
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const fail = (status: number, body: unknown = {}) => ({ ok: false, status, json: async () => body })

const needsInfo = {
  id: "customer-1",
  status: "NEEDS_INFO",
  fields: {
    first_name: { type: "string", description: "First name" },
    photo_id_front: { type: "binary", description: "ID, front" },
  },
}

function Wallet({ children }: { children: React.ReactNode }) {
  const { setWallet } = useStellarContext()
  React.useEffect(() => {
    setWallet(WALLET)
  }, [setWallet])
  return <>{children}</>
}

function Provider({ children }: { children: React.ReactNode }) {
  return (
    <StellarProvider network="testnet">
      <Wallet>{children}</Wallet>
    </StellarProvider>
  )
}

function useSubject() {
  const { queryStore } = useStellarContext()
  return { kyc: useSep12({ homeDomain: HOME_DOMAIN, token: "jwt-token" }), queryStore }
}

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
  ;(fetchAnchorInfo as jest.Mock).mockResolvedValue(anchor(KYC_SERVER))
  localStorage.clear()
  sessionStorage.clear()
})

test("loads the status with the fields to ask for", async () => {
  fetchMock.mockResolvedValue(ok(needsInfo))
  const { result } = renderHook(useSubject, { wrapper: Provider })

  await waitFor(() => expect(result.current.kyc.status).toBe("NEEDS_INFO"))
  expect(Object.keys(result.current.kyc.fields)).toEqual(["first_name", "photo_id_front"])
  expect(result.current.kyc.fields.photo_id_front.type).toBe("binary")
})

test("submit() sends a file as multipart, then reloads the status", async () => {
  fetchMock
    .mockResolvedValueOnce(ok(needsInfo))
    .mockResolvedValueOnce(ok({ id: "customer-1" }))
    .mockResolvedValueOnce(ok({ id: "customer-1", status: "PROCESSING" }))
  const { result } = renderHook(useSubject, { wrapper: Provider })
  await waitFor(() => expect(result.current.kyc.status).toBe("NEEDS_INFO"))

  const file = new Blob(["invented-image-bytes"], { type: "image/png" })
  await act(async () => {
    await expect(
      result.current.kyc.submit({ first_name: SECRET_NAME, photo_id_front: file })
    ).resolves.toBe("customer-1")
  })

  const [, init] = fetchMock.mock.calls[1]
  expect(init.method).toBe("PUT")
  expect(init.body).toBeInstanceOf(FormData)
  expect((init.body as FormData).get("id")).toBe("customer-1")
  expect(result.current.kyc.status).toBe("PROCESSING")
  expect(result.current.kyc.submitting).toBe(false)
})

test("no submitted value ends up in the cache, storage, logs or error.raw", async () => {
  const logs = [
    jest.spyOn(console, "log").mockImplementation(() => undefined),
    jest.spyOn(console, "warn").mockImplementation(() => undefined),
    jest.spyOn(console, "error").mockImplementation(() => undefined),
  ]
  fetchMock
    .mockResolvedValueOnce(ok(needsInfo))
    .mockResolvedValueOnce(ok({ id: "customer-1" }))
    .mockResolvedValueOnce(ok({ ...needsInfo, status: "PROCESSING" }))
    .mockResolvedValueOnce(fail(400, { error: `bad id_number ${SECRET_ID_NUMBER}` }))
  const { result } = renderHook(useSubject, { wrapper: Provider })
  await waitFor(() => expect(result.current.kyc.status).toBe("NEEDS_INFO"))

  await act(async () => {
    await result.current.kyc.submit({ first_name: SECRET_NAME })
  })
  await act(async () => {
    await result.current.kyc.submit({ id_number: SECRET_ID_NUMBER }).catch(() => undefined)
  })

  const error = result.current.kyc.error
  expect(error?.code).toBe("VALIDATION_ERROR")
  const store = result.current.queryStore as unknown as { entries: Map<string, unknown> }
  const everything = JSON.stringify({
    cache: Array.from(store.entries.entries()),
    local: { ...localStorage },
    session: { ...sessionStorage },
    logs: logs.map(spy => spy.mock.calls),
    error: { message: error?.message, raw: error?.raw },
  })
  for (const secret of [SECRET_NAME, SECRET_ID_NUMBER]) {
    expect(everything).not.toContain(secret)
  }
  logs.forEach(spy => spy.mockRestore())
})

test("remove() deletes the connected account's customer", async () => {
  fetchMock.mockResolvedValueOnce(ok(needsInfo)).mockResolvedValueOnce(ok({}))
  const { result } = renderHook(useSubject, { wrapper: Provider })
  await waitFor(() => expect(result.current.kyc.status).toBe("NEEDS_INFO"))

  await act(async () => {
    await result.current.kyc.remove()
  })

  const [url, init] = fetchMock.mock.calls[1]
  expect(url).toBe(`${KYC_SERVER}/customer/${ACCOUNT}`)
  expect(init.method).toBe("DELETE")
  expect(result.current.kyc.customer).toBeNull()
})

test("an anchor without a KYC server gives a clear error", async () => {
  ;(fetchAnchorInfo as jest.Mock).mockResolvedValue(anchor(null))
  const { result } = renderHook(useSubject, { wrapper: Provider })

  await waitFor(() => expect(result.current.kyc.error).not.toBeNull())
  expect(result.current.kyc.error?.message).toMatch(/KYC_SERVER/)
  expect(fetchMock).not.toHaveBeenCalled()
})

test("nothing is requested without a token", async () => {
  const { result } = renderHook(() => useSep12({ homeDomain: HOME_DOMAIN, token: null }), {
    wrapper: Provider,
  })
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.status).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})
