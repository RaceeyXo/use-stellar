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
 * Horizon answers a `prev` link in the inverted order: going back from a page
 * sorted `asc` returns the earlier records sorted `desc`. This puts the records
 * back in the order the caller asked for and swaps the links to match:
 *
 * - `next()` is Horizon's `prev` of the inverted page, which moves forward
 *   again and already comes back in the requested order.
 * - `prev()` is Horizon's `next` of the inverted page, which keeps moving back
 *   and is still inverted, like any page reached through `prev()`.
 *
 * So every `prev()` result needs restoring and every `next()` result does
 * not, however the caller got to the current page. `turnPage` does this.
 */
export function restorePrevPage<T>(page: HorizonPage<T>): HorizonPage<T> {
  return {
    records: [...page.records].reverse(),
    next: () => page.prev(),
    prev: () => page.next(),
  }
}

export interface TurnedPage<T> {
  /** The page just loaded. Call its `next`/`prev` for the following step. */
  page: HorizonPage<T>
  /** At most `limit` records, in the order the first page was requested in. */
  records: T[]
  hasNext: boolean
  hasPrev: boolean
}

/**
 * Loads the page after or before the current one, for every paginated hook.
 * `load` is the current page's `next` or `prev`. Pages are requested at
 * `limit + 1`: going forward the extra record is at the end, going back it is
 * at the start once the records are restored, and it is dropped from that end.
 */
export async function turnPage<T>(
  load: () => Promise<HorizonPage<T>>,
  direction: "next" | "prev",
  limit: number
): Promise<TurnedPage<T>> {
  const loaded = await load()
  const page = direction === "prev" ? restorePrevPage(loaded) : loaded
  const hasMore = page.records.length > limit
  const records = !hasMore
    ? page.records
    : direction === "next"
      ? page.records.slice(0, limit)
      : page.records.slice(page.records.length - limit)
  return {
    page,
    records,
    hasNext: direction === "next" ? hasMore : true,
    hasPrev: direction === "prev" ? hasMore : true,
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
