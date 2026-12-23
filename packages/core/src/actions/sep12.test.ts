import { deleteSep12Customer, getSep12Customer, putSep12Customer } from "./sep12"
import type { Sep12Status } from "../types"

const ACCOUNT = "GB65ETJ2LKSZSZGI5U7P2HU55VRTWHBIPRRJUF5VJPOJERCKIOTBHTQD"
const KYC_SERVER = "https://testanchor.example.org/kyc"
const runtime = { kycServer: KYC_SERVER, token: "jwt-token" }
// Invented customer data.
const SECRET_NAME = "Testy-Invented-Name"
const SECRET_ID_NUMBER = "INVENTED-ID-0001"

const fetchMock = jest.fn()
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const fail = (status: number, body: unknown = {}) => ({ ok: false, status, json: async () => body })

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
})

test.each<Sep12Status>(["NEEDS_INFO", "PROCESSING", "ACCEPTED", "REJECTED"])(
  "GET /customer returns %s with field descriptions",
  async status => {
    fetchMock.mockResolvedValue(
      ok({
        id: "customer-1",
        status,
        fields: {
          first_name: { type: "string", description: "First name" },
          photo_id_front: { type: "binary", description: "ID, front", optional: true },
          id_type: { type: "string", description: "ID type", choices: ["passport", "id_card"] },
        },
        provided_fields: {
          last_name: { type: "string", description: "Last name", status: "ACCEPTED" },
        },
        message: status === "REJECTED" ? "Rejected for testing" : undefined,
      })
    )

    const customer = await getSep12Customer(runtime, { type: "sep6-deposit", account: ACCOUNT })

    const [url, init] = fetchMock.mock.calls[0]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe(`${KYC_SERVER}/customer`)
    expect(parsed.searchParams.get("type")).toBe("sep6-deposit")
    expect(parsed.searchParams.get("account")).toBe(ACCOUNT)
    expect(init.headers.Authorization).toBe("Bearer jwt-token")
    expect(customer.status).toBe(status)
    expect(customer.id).toBe("customer-1")
    expect(customer.fields.first_name).toEqual({
      type: "string",
      description: "First name",
      optional: false,
    })
    expect(customer.fields.photo_id_front.optional).toBe(true)
    expect(customer.fields.id_type.choices).toEqual(["passport", "id_card"])
    expect(customer.providedFields.last_name.status).toBe("ACCEPTED")
    expect(customer.message).toBe(status === "REJECTED" ? "Rejected for testing" : null)
  }
)

test("an unknown status is refused", async () => {
  fetchMock.mockResolvedValue(ok({ status: "SOMETHING_ELSE" }))
  await expect(getSep12Customer(runtime)).rejects.toMatchObject({ code: "UNKNOWN" })
})

test("text-only fields are sent as JSON", async () => {
  fetchMock.mockResolvedValue(ok({ id: "customer-1" }))
  await expect(
    putSep12Customer(runtime, { first_name: SECRET_NAME }, { type: "sep6-deposit" })
  ).resolves.toBe("customer-1")

  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe(`${KYC_SERVER}/customer`)
  expect(init.method).toBe("PUT")
  expect(init.headers["Content-Type"]).toBe("application/json")
  expect(JSON.parse(init.body)).toEqual({ type: "sep6-deposit", first_name: SECRET_NAME })
})

test("a file field is sent as multipart, after the text fields", async () => {
  fetchMock.mockResolvedValue(ok({ id: "customer-1" }))
  const file = new Blob(["invented-image-bytes"], { type: "image/png" })

  await putSep12Customer(runtime, { photo_id_front: file, first_name: SECRET_NAME }, { id: "c-1" })

  const init = fetchMock.mock.calls[0][1]
  expect(init.body).toBeInstanceOf(FormData)
  // fetch sets multipart/form-data with its boundary itself.
  expect(init.headers["Content-Type"]).toBeUndefined()
  const form = init.body as FormData
  expect(Array.from(form.keys())).toEqual(["id", "first_name", "photo_id_front"])
  expect(form.get("first_name")).toBe(SECRET_NAME)
  expect(form.get("photo_id_front")).toBeInstanceOf(Blob)
})

test("DELETE /customer/:account removes the customer", async () => {
  fetchMock.mockResolvedValue(ok({}))
  await deleteSep12Customer(runtime, ACCOUNT)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe(`${KYC_SERVER}/customer/${ACCOUNT}`)
  expect(init.method).toBe("DELETE")
  expect(init.headers.Authorization).toBe("Bearer jwt-token")
})

test("no KYC server or no token gives a clear error and sends nothing", async () => {
  await expect(getSep12Customer({ kycServer: null, token: "t" })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/KYC_SERVER/),
  })
  await expect(putSep12Customer({ kycServer: KYC_SERVER, token: null }, {})).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/SEP-10 token/),
  })
  expect(fetchMock).not.toHaveBeenCalled()
})

test("no submitted value ends up in an error, even when the anchor echoes it", async () => {
  fetchMock.mockResolvedValueOnce(
    fail(400, { error: `invalid id_number ${SECRET_ID_NUMBER} for ${SECRET_NAME}` })
  )
  const httpErr = await putSep12Customer(runtime, {
    first_name: SECRET_NAME,
    id_number: SECRET_ID_NUMBER,
  }).catch(e => e)

  fetchMock.mockRejectedValueOnce(new Error(`socket closed while sending ${SECRET_ID_NUMBER}`))
  const transportErr = await putSep12Customer(runtime, { id_number: SECRET_ID_NUMBER }).catch(
    e => e
  )

  for (const err of [httpErr, transportErr]) {
    expect(err.code).toBeDefined()
    const dump = JSON.stringify({ message: err.message, raw: err.raw, stack: err.stack })
    expect(dump).not.toContain(SECRET_NAME)
    expect(dump).not.toContain(SECRET_ID_NUMBER)
  }
  expect(httpErr).toMatchObject({ code: "VALIDATION_ERROR", raw: { response: { status: 400 } } })
})
