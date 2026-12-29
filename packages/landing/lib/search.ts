/**
 * Ranks docs pages for a query. Pure, so the search dialog (in the browser)
 * and the MCP server (on the server) share one ranking.
 */

export type SearchablePage = {
  title: string
  href: string
  section: string
  description: string
  headings: { text: string; id: string }[]
  /** Page text. Optional: the dialog ships without it, the MCP server has it. */
  body?: string
}

export type SearchHit = {
  page: SearchablePage
  /** The heading the query matched, when it matched one better than the title. */
  heading?: { text: string; id: string }
  score: number
}

const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ")
/** "use balance", "usebalance" and "useBalance" all find useBalance. */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

export function searchDocs(pages: SearchablePage[], query: string, limit = 12): SearchHit[] {
  const q = norm(query.trim())
  if (!q) return []
  const terms = q.split(" ").filter(Boolean)
  const qs = squash(query)

  const hits: SearchHit[] = []
  for (const page of pages) {
    const title = norm(page.title)
    const titleSquashed = squash(page.title)
    let score = 0

    if (titleSquashed === qs) score += 100
    else if (titleSquashed.startsWith(qs)) score += 60
    else if (titleSquashed.includes(qs)) score += 40
    else if (terms.every(t => title.includes(t))) score += 30

    let heading: SearchHit["heading"]
    let headingScore = 0
    for (const h of page.headings) {
      const text = norm(h.text)
      const s = squash(h.text) === qs ? 25 : terms.every(t => text.includes(t)) ? 15 : 0
      if (s > headingScore) {
        headingScore = s
        heading = h
      }
    }
    score += headingScore

    const description = norm(page.description)
    if (terms.every(t => description.includes(t))) score += 10

    if (page.body) {
      const body = norm(page.body)
      if (terms.every(t => body.includes(t))) {
        // Pages that keep mentioning the terms rank above a passing mention.
        const count = terms.reduce((n, t) => n + Math.min(body.split(t).length - 1, 10), 0)
        score += 4 + count
      }
    }

    // Prefer the React hook over the Vue composable of the same name, and
    // guides over reference when they tie.
    if (score > 0 && page.section === "Hooks") score += 2

    if (score > 0)
      hits.push({
        page,
        heading: headingScore > 0 && score - headingScore < 30 ? heading : undefined,
        score,
      })
  }

  return hits
    .sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title))
    .slice(0, limit)
}
