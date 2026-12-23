import { useCallback, useEffect, useRef, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError, type StellarError } from "../errors"
import { useAnchor } from "./useAnchor"
import { deleteSep12Customer, getSep12Customer, putSep12Customer } from "../actions/sep12"
import type { Sep12Customer, Sep12FieldValue, UseSep12Options, UseSep12Return } from "../types"

const asError = (cause: unknown): StellarError => toStellarError(cause) ?? (cause as StellarError)

/**
 * SEP-12: identifies a customer to an anchor before it moves money.
 *
 * Reads the customer's status (`NEEDS_INFO`, `PROCESSING`, `ACCEPTED`,
 * `REJECTED`) with the fields the anchor still needs, so you can build the
 * form from `fields`. `submit()` sends values, including files as multipart,
 * and `remove()` deletes the customer's data on the anchor.
 *
 * Needs a SEP-10 `token` from `useSep10Auth`. Customer data is kept in this
 * component only: it never goes to the query cache, storage, logs or errors.
 *
 * @example
 * const { token } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
 * const { status, fields, submit } = useSep12({ homeDomain: "testanchor.stellar.org", token })
 */
export function useSep12({
  homeDomain,
  token,
  account,
  memo,
  type,
  lang,
  autoFetch = true,
}: UseSep12Options): UseSep12Return {
  const { wallet } = useStellarContext()
  const { anchor, loading: anchorLoading, error: anchorError } = useAnchor({ homeDomain })
  const kycServer = anchor?.kycServer ?? null

  const [customer, setCustomer] = useState<Sep12Customer | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const request = useRef(0)

  const refetch = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    setError(null)
    try {
      if (anchorError) throw anchorError
      const next = await getSep12Customer({ kycServer, token }, { account, memo, type, lang })
      if (id === request.current) setCustomer(next)
    } catch (cause) {
      if (id === request.current) {
        setCustomer(null)
        setError(asError(cause))
      }
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [anchorError, kycServer, token, account, memo, type, lang])

  useEffect(() => {
    // A new anchor, token or customer starts from a clean slate.
    setCustomer(null)
    setError(null)
    if (autoFetch && anchor && token) void refetch()
    return () => {
      request.current += 1
    }
  }, [autoFetch, anchor, token, refetch])

  const submit = useCallback(
    async (fields: Record<string, Sep12FieldValue>): Promise<string> => {
      setSubmitting(true)
      setError(null)
      try {
        const id = await putSep12Customer({ kycServer, token }, fields, {
          id: customer?.id ?? undefined,
          account,
          memo,
          type,
        })
        await refetch()
        return id
      } catch (cause) {
        const next = asError(cause)
        setError(next)
        throw next
      } finally {
        setSubmitting(false)
      }
    },
    [kycServer, token, customer?.id, account, memo, type, refetch]
  )

  const remove = useCallback(async (): Promise<void> => {
    setSubmitting(true)
    setError(null)
    try {
      await deleteSep12Customer({ kycServer, token }, account ?? wallet.address ?? "", { memo })
      request.current += 1
      setCustomer(null)
    } catch (cause) {
      const next = asError(cause)
      setError(next)
      throw next
    } finally {
      setSubmitting(false)
    }
  }, [kycServer, token, account, wallet.address, memo])

  return {
    customer,
    status: customer?.status ?? null,
    fields: customer?.fields ?? {},
    providedFields: customer?.providedFields ?? {},
    loading: anchorLoading || loading,
    submitting,
    error: error ?? anchorError,
    refetch,
    submit,
    remove,
  }
}
