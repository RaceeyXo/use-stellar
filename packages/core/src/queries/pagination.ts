/**
 * Framework-neutral cursor helpers for Horizon collection pages.
 *
 * Every paginated fetcher over-fetches by one record: if Horizon returns
 * `limit + 1` records, another page exists. The naive `records.length >=
 * limit` test reports `hasNext: true` whenever the total is an exact multiple
 * of the page size, stranding the caller on an empty final page.
 */

export interface HorizonPage<T> {
  records: T[]
  next: () => Promise<HorizonPage<T>>
  prev: () => Promise<HorizonPage<T>>
}

export interface PageResult<T> {
  records: T[]
  nextCursor: (() => Promise<HorizonPage<unknown>>) | null
  prevCursor: (() => Promise<HorizonPage<unknown>>) | null
  hasNext: boolean
  hasPrev: boolean
}

/**
 * Slices an over-fetched Horizon page (requested at `limit + 1`) down to
 * `limit` records and derives `hasNext`/`hasPrev` from the actual record
 * count rather than a naive `>= limit` comparison.
 */
export function splitOverfetchedPage<T>(
  records: T[],
  limit: number,
  hadCursor: boolean
): { records: T[]; hasNext: boolean; hasPrev: boolean } {
  const hasNext = records.length > limit
  return {
    records: hasNext ? records.slice(0, limit) : records,
    hasNext,
    hasPrev: hadCursor,
  }
}

/**
 * Horizon builds `prev` by inverting the sort order. Reverse the records back
 * to the requested order and swap `next`/`prev` so paging continues in the
 * original direction.
 */
export function restorePrevPage<T>(page: HorizonPage<T>): HorizonPage<T> {
  return {
    records: [...page.records].reverse(),
    next: async () => restorePrevPage(await page.prev()),
    prev: async () => restorePrevPage(await page.next()),
  }
}

/**
 * After `restorePrevPage`, an over-fetched extra record sits at the start of
 * the reversed list. Drop it from that end and report whether another earlier
 * page exists.
 */
export function splitPrevOverfetchedPage<T>(
  records: T[],
  limit: number
): { records: T[]; hasPrev: boolean } {
  const hasPrev = records.length > limit
  return {
    records: hasPrev ? records.slice(records.length - limit) : records,
    hasPrev,
  }
}

type Order = "asc" | "desc"

const flipOrder = (order: Order): Order => (order === "asc" ? "desc" : "asc")

/**
 * Horizon's `next` link starts after the last record of the response. On an
 * over-fetched page that record is the hidden extra one, so following the
 * link would skip it. This wraps a page so `next()` starts after the last
 * record the caller was shown instead, and wraps every page reached from it
 * the same way. `prev()` needs no change: the first record is always shown.
 *
 * `fetchAfter` requests `limit + 1` records after `cursor` in `order`.
 */
export function keepHiddenRecord<T extends { paging_token: string }>(
  page: HorizonPage<T>,
  limit: number,
  order: Order,
  fetchAfter: (cursor: string, order: Order) => Promise<HorizonPage<T>>
): HorizonPage<T> {
  return {
    records: page.records,
    next: async () => {
      const next =
        page.records.length > limit
          ? await fetchAfter(page.records[limit - 1].paging_token, order)
          : await page.next()
      return keepHiddenRecord(next, limit, order, fetchAfter)
    },
    // Horizon answers a prev link in the opposite order, so the pages
    // reached from it continue in that order.
    prev: async () => keepHiddenRecord(await page.prev(), limit, flipOrder(order), fetchAfter),
  }
}
