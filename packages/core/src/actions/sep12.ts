import { createStellarError, toStellarError, StellarError, type StellarErrorCode } from "../errors"
import type {
  Sep12Customer,
  Sep12CustomerQuery,
  Sep12FieldDescription,
  Sep12FieldValue,
  Sep12ProvidedField,
  Sep12Status,
} from "../types"
import { stripTrailingSlashes } from "../utils/url"

/**
 * Where to send SEP-12 requests: `AnchorInfo.kycServer` and a SEP-10 JWT.
 *
 * Customer data never leaves these functions except in the request to the
 * anchor: it is not cached, stored, logged, or copied into an error.
 */
export interface Sep12Runtime {
  kycServer: string | null
  token: string | null | undefined
}

const STATUSES: readonly Sep12Status[] = ["ACCEPTED", "PROCESSING", "NEEDS_INFO", "REJECTED"]

function check(runtime: Sep12Runtime): { base: string; token: string } {
  if (!runtime.kycServer) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "This anchor does not support SEP-12: its stellar.toml has no KYC_SERVER."
    )
  }
  if (!runtime.token) {
    throw createStellarError(
      "VALIDATION_ERROR",
      "SEP-12 needs a SEP-10 token. Authenticate with useSep10Auth and pass its `token`."
    )
  }
  return { base: stripTrailingSlashes(runtime.kycServer), token: runtime.token }
}

function codeForStatus(status: number): StellarErrorCode {
  if (status === 429) return "RATE_LIMITED"
  if (status === 404) return "NOT_FOUND"
  if (status >= 400 && status < 500) return "VALIDATION_ERROR"
  return "NETWORK_ERROR"
}

/**
 * The error for a failed response. Only the HTTP status is kept: an anchor
 * may echo submitted values back in its body, so the body is never read into
 * the message or `raw`.
 */
function httpError(action: string, status: number) {
  return createStellarError(
    codeForStatus(status),
    `${action} failed: the anchor responded ${status}.`,
    {
      raw: { response: { status } },
    }
  )
}

/**
 * Maps anything thrown while talking to the anchor to a StellarError. Errors
 * built in this file are kept: their message and `raw` hold only the HTTP
 * status. Anything else gets its code's default message and no `raw`, since
 * it could reference the request.
 */
function sanitize(err: unknown, signal?: AbortSignal) {
  if (signal?.aborted || err instanceof StellarError) return err
  const mapped = toStellarError(err)
  if (!mapped) return err
  return createStellarError(mapped.code)
}

function toFields<T extends Sep12FieldDescription>(value: unknown): Record<string, T> {
  const out: Record<string, T> = {}
  if (!value || typeof value !== "object") return out
  for (const [name, raw] of Object.entries(value as Record<string, Record<string, unknown>>)) {
    if (!raw || typeof raw !== "object") continue
    out[name] = {
      ...raw,
      type: raw.type,
      description: typeof raw.description === "string" ? raw.description : "",
      optional: raw.optional === true,
      ...(Array.isArray(raw.choices) ? { choices: raw.choices.map(String) } : {}),
    } as T
  }
  return out
}

function setParams(url: URL, params: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value)
  }
}

/**
 * `GET /customer`: the customer's status and the fields the anchor needs.
 * `fields` describe what to ask for, so an app can build its form from them.
 */
export async function getSep12Customer(
  runtime: Sep12Runtime,
  query: Sep12CustomerQuery = {},
  options: { signal?: AbortSignal } = {}
): Promise<Sep12Customer> {
  const { base, token } = check(runtime)
  try {
    const url = new URL(`${base}/customer`)
    setParams(url, {
      id: query.id,
      account: query.account,
      memo: query.memo,
      type: query.type,
      lang: query.lang,
    })
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: options.signal,
    })
    if (!response.ok) throw httpError("Reading the customer", response.status)
    const body = (await response.json()) as Record<string, unknown>
    const status = body.status as Sep12Status
    if (!STATUSES.includes(status)) {
      throw createStellarError("UNKNOWN", "The anchor returned an unknown SEP-12 status.")
    }
    return {
      id: typeof body.id === "string" ? body.id : null,
      status,
      fields: toFields<Sep12FieldDescription>(body.fields),
      providedFields: toFields<Sep12ProvidedField>(body.provided_fields),
      message: typeof body.message === "string" ? body.message : null,
    }
  } catch (err) {
    throw sanitize(err, options.signal)
  }
}

/**
 * `PUT /customer`: sends customer fields. Text-only fields go as JSON; when
 * any value is a file (`Blob`/`File`) the request is `multipart/form-data`,
 * with files after the text fields as SEP-12 requires. Resolves to the
 * customer id.
 */
export async function putSep12Customer(
  runtime: Sep12Runtime,
  fields: Record<string, Sep12FieldValue>,
  query: Sep12CustomerQuery = {},
  options: { signal?: AbortSignal } = {}
): Promise<string> {
  const { base, token } = check(runtime)
  try {
    const meta: Record<string, string | undefined> = {
      id: query.id,
      account: query.account,
      memo: query.memo,
      type: query.type,
    }
    const entries = Object.entries(fields)
    const hasFile = entries.some(
      ([, value]) => typeof Blob !== "undefined" && value instanceof Blob
    )
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    let body: BodyInit

    if (hasFile) {
      const form = new FormData()
      for (const [name, value] of Object.entries(meta)) if (value) form.append(name, value)
      for (const [name, value] of entries) if (typeof value === "string") form.append(name, value)
      for (const [name, value] of entries) if (typeof value !== "string") form.append(name, value)
      // No Content-Type: fetch adds multipart/form-data with its boundary.
      body = form
    } else {
      const json: Record<string, string> = {}
      for (const [name, value] of Object.entries(meta)) if (value) json[name] = value
      for (const [name, value] of entries) json[name] = value as string
      headers["Content-Type"] = "application/json"
      body = JSON.stringify(json)
    }

    const response = await fetch(`${base}/customer`, {
      method: "PUT",
      headers,
      body,
      signal: options.signal,
    })
    if (!response.ok) throw httpError("Submitting customer details", response.status)
    const result = (await response.json().catch(() => ({}))) as { id?: unknown }
    if (typeof result.id !== "string") {
      throw createStellarError("UNKNOWN", "The anchor did not return a customer id.")
    }
    return result.id
  } catch (err) {
    throw sanitize(err, options.signal)
  }
}

/** `DELETE /customer/:account`: removes the customer's data from the anchor. */
export async function deleteSep12Customer(
  runtime: Sep12Runtime,
  account: string,
  query: Pick<Sep12CustomerQuery, "memo"> = {},
  options: { signal?: AbortSignal } = {}
): Promise<void> {
  const { base, token } = check(runtime)
  if (!account) {
    throw createStellarError("VALIDATION_ERROR", "Removing a customer needs an account.")
  }
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    const init: RequestInit = { method: "DELETE", headers, signal: options.signal }
    if (query.memo) {
      headers["Content-Type"] = "application/json"
      init.body = JSON.stringify({ memo: query.memo })
    }
    const response = await fetch(`${base}/customer/${encodeURIComponent(account)}`, init)
    if (!response.ok) throw httpError("Removing the customer", response.status)
  } catch (err) {
    throw sanitize(err, options.signal)
  }
}
