import fs from "node:fs"
import path from "node:path"
import GithubSlugger from "github-slugger"
import { absoluteUrl, site } from "./site"

/**
 * Reads the monorepo's docs/ folder at build time. Everything the docs site
 * shows (routes, sidebar, table of contents, sitemap) is derived from here,
 * so adding a markdown file is all it takes to publish a page.
 */

const DOCS_DIR = path.join(process.cwd(), "..", "..", "docs")

export type SectionId =
  "getting-started" | "guides" | "hooks" | "vue" | "react-native" | "svelte" | "reference"

type SectionConfig = {
  id: SectionId
  title: string
  /** Pages listed first, in this order. The rest follow alphabetically. */
  order?: string[]
}

export const SECTIONS: SectionConfig[] = [
  {
    id: "getting-started",
    title: "Getting started",
    order: ["introduction", "installation", "quickstart", "stellar-provider", "ai"],
  },
  {
    id: "guides",
    title: "Guides",
    order: [
      "wallets",
      "networks",
      "caching",
      "error-handling",
      "payment-links",
      "ssr",
      "typescript",
      "vue",
    ],
  },
  { id: "hooks", title: "Hooks" },
  { id: "vue", title: "Vue" },
  {
    id: "react-native",
    title: "React Native",
    order: [
      "installation",
      "provider-props",
      "mobile-wallets",
      "deep-links",
      "storage",
      "testing",
      "troubleshooting",
    ],
  },
  { id: "svelte", title: "Svelte" },
  { id: "reference", title: "Reference" },
]

export type Heading = { depth: 2 | 3; text: string; id: string }

export type Doc = {
  section: SectionId
  /** File name without extension, e.g. "use-balance". */
  name: string
  href: string
  /** Path relative to docs/, e.g. "hooks/use-balance.md". */
  file: string
  title: string
  description: string
  headings: Heading[]
  body: string
  lastModified: Date
}

export type NavPage = { title: string; href: string; code: boolean }

export type NavSection = {
  id: SectionId
  title: string
  /** One-line summary for the docs home page. */
  blurb: string
  pages: NavPage[]
  /** The same pages, split into titled groups. A single untitled group when the section has none. */
  groups: { title?: string; pages: NavPage[] }[]
}

/**
 * Hooks and Vue composables by task, so a 48-page list reads as nine short
 * ones. Keys are page names without the `use-` prefix; Vue and React share
 * them. A page not listed here lands in "More", so a new hook still shows.
 */
const HOOK_GROUPS: { title: string; names: string[] }[] = [
  { title: "Setup", names: ["index", "create-stellar-plugin", "create-stellar-test-harness"] },
  {
    title: "Wallet and network",
    names: ["wallet", "available-wallets", "network", "sign-message", "friend-bot"],
  },
  {
    title: "Accounts",
    names: [
      "account",
      "account-exists",
      "balance",
      "create-account",
      "account-merge",
      "set-options",
      "manage-data",
      "federation-lookup",
      "resolve-recipient",
    ],
  },
  {
    title: "Payments",
    names: [
      "send-payment",
      "path-payment",
      "payment-paths",
      "payments",
      "payment-history",
      "stream-payments",
    ],
  },
  {
    title: "Assets and trustlines",
    names: [
      "asset",
      "add-trustline",
      "remove-trustline",
      "claimable-balance",
      "create-claimable-balance",
      "claim-claimable-balance",
    ],
  },
  {
    title: "Trading",
    names: [
      "offers",
      "manage-offers",
      "orderbook",
      "trades",
      "trade-aggregations",
      "liquidity-pool",
    ],
  },
  {
    title: "Transactions",
    names: [
      "transaction",
      "transaction-history",
      "operations",
      "submit-operations",
      "fee-stats",
      "fee-bump",
    ],
  },
  {
    title: "Soroban contracts",
    names: [
      "soroban-contract",
      "soroban-write",
      "soroban-restore",
      "contract-data",
      "contract-events",
      "token",
    ],
  },
  { title: "Anchors (SEPs)", names: ["anchor", "sep10-auth", "sep12", "sep38-quote"] },
]

const GROUPED_SECTIONS: SectionId[] = ["hooks", "vue"]

const BLURBS: Record<SectionId, string> = {
  "getting-started": "Install, wrap your app in StellarProvider and ship a first payment.",
  guides: "Wallets, networks, caching, errors, SSR and TypeScript in depth.",
  hooks: "Every React hook, with parameters, return values and examples.",
  vue: "The same API as Vue 3 composables, plus the plugin and test harness.",
  "react-native": "Mobile wallets, deep links, secure storage and testing on React Native.",
  svelte: "Rune-based reads for Svelte 5.",
  reference: "Shared types and error codes.",
}

let cache: Doc[] | undefined

export function getAllDocs(): Doc[] {
  if (cache) return cache
  const docs: Doc[] = []

  for (const section of SECTIONS) {
    const dir = path.join(DOCS_DIR, section.id)
    if (!fs.existsSync(dir)) continue

    const names = fs
      .readdirSync(dir)
      .filter(f => f.endsWith(".md"))
      .map(f => f.slice(0, -3))
      .sort((a, b) => rank(section, a) - rank(section, b) || a.localeCompare(b))

    for (const name of names) {
      const file = `${section.id}/${name}.md`
      const fullPath = path.join(DOCS_DIR, file)
      const doc = parseDoc(fs.readFileSync(fullPath, "utf8"))
      if (!doc) {
        // A page needs a leading "# Title". Anything else (a stray test file,
        // a half-written draft) is left off the site rather than rendered raw.
        console.warn(`[docs] Skipping docs/${file}: it does not start with a "# Title" heading.`)
        continue
      }
      docs.push({
        section: section.id,
        name,
        href: `/docs/${section.id}/${name}`,
        file,
        lastModified: fs.statSync(fullPath).mtime,
        ...doc,
      })
    }
  }

  cache = docs
  return docs
}

export function getDoc({ section, page }: { section: string; page: string }): Doc | undefined {
  return getAllDocs().find(d => d.section === section && d.name === page)
}

export function getNav(): NavSection[] {
  const docs = getAllDocs()
  return SECTIONS.map(s => {
    const sectionDocs = docs.filter(d => d.section === s.id)
    const toPage = (d: Doc): NavPage => ({
      title: d.title,
      href: d.href,
      code: /^use[A-Z]/.test(d.title),
    })
    return {
      id: s.id,
      title: s.title,
      blurb: BLURBS[s.id],
      pages: sectionDocs.map(toPage),
      groups: GROUPED_SECTIONS.includes(s.id)
        ? groupPages(sectionDocs).map(g => ({ title: g.title, pages: g.docs.map(toPage) }))
        : [{ pages: sectionDocs.map(toPage) }],
    }
  }).filter(s => s.pages.length > 0)
}

function groupPages(docs: Doc[]) {
  const key = (d: Doc) => d.name.replace(/^use-/, "")
  const groups = HOOK_GROUPS.map(g => ({
    title: g.title,
    docs: g.names.map(n => docs.find(d => key(d) === n)).filter((d): d is Doc => !!d),
  }))
  const listed = new Set(HOOK_GROUPS.flatMap(g => g.names))
  const rest = docs.filter(d => !listed.has(key(d)))
  if (rest.length) groups.push({ title: "More", docs: rest })
  return groups.filter(g => g.docs.length > 0)
}

/** Title, headings and summary of every page, for the search dialog and the MCP server. */
export type SearchEntry = {
  title: string
  href: string
  section: string
  description: string
  headings: { text: string; id: string }[]
}

export function getSearchIndex(): SearchEntry[] {
  return getAllDocs().map(d => ({
    title: d.title,
    href: d.href,
    section: sectionTitle(d.section),
    description: d.description,
    headings: d.headings.map(({ text, id }) => ({ text, id })),
  }))
}

/**
 * A page as standalone markdown for an LLM: its title, a source line, and the
 * body with every relative link made absolute, so it reads the same pasted
 * into a chat as it does on the site. Doc links point at their .md version.
 */
export function toLlmMarkdown(doc: Doc): string {
  let inFence = false
  const body = doc.body
    .split("\n")
    .map(line => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
      if (inFence) return line
      return line.replace(
        /(!?)\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g,
        (all, bang, text, href, title) => {
          if (bang) return all
          return `[${text}](${absoluteDocLink(href, doc.file)}${title})`
        }
      )
    })
    .join("\n")
    .trim()
  return `# ${doc.title}\n\nSource: ${absoluteUrl(doc.href)}\n\n${body}\n`
}

/** The URL of a page's markdown version. */
export function markdownUrl(doc: Doc) {
  return absoluteUrl(`${doc.href}.md`)
}

function absoluteDocLink(href: string, fromFile: string) {
  if (href.startsWith("#")) return href
  const to = resolveDocLink(href, fromFile)
  if (!to.startsWith("/")) return to
  const [route, hash] = to.split("#")
  const isDoc = getAllDocs().some(d => d.href === route)
  return absoluteUrl(isDoc ? `${route}.md` : route) + (hash ? `#${hash}` : "")
}

export function getSiblings(doc: Doc) {
  const docs = getAllDocs()
  const i = docs.findIndex(d => d.href === doc.href)
  return { prev: docs[i - 1], next: docs[i + 1] }
}

export function sectionTitle(id: SectionId) {
  return SECTIONS.find(s => s.id === id)?.title ?? id
}

/**
 * Turns a markdown link written for GitHub (./use-balance.md#returns) into a
 * site route. Links to repo files outside docs/ go to GitHub instead.
 */
export function resolveDocLink(href: string, fromFile: string): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/")) return href

  const [target, hash] = href.split("#")
  const repoPath = path.posix.normalize(
    path.posix.join("docs", path.posix.dirname(fromFile), target)
  )
  const suffix = hash ? `#${hash}` : ""

  if (repoPath.startsWith("docs/") && repoPath.endsWith(".md")) {
    const route = `/${repoPath.slice(0, -3)}`
    if (getAllDocs().some(d => d.href === route)) return route + suffix
  }
  return site.blobUrl(repoPath) + suffix
}

/* ------------------------------------------------------------------ */

function rank(section: SectionConfig, name: string) {
  const i = section.order?.indexOf(name) ?? -1
  return i === -1 ? Number.MAX_SAFE_INTEGER : i
}

function parseDoc(source: string) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")
  const lines = text.split("\n")
  const first = lines.findIndex(l => l.trim() !== "")
  const h1 = lines[first]?.match(/^#\s+(.+?)\s*#*$/)
  if (!h1) return undefined

  const title = plainText(h1[1])
  return {
    title,
    description: describe(lines.slice(first + 1)),
    headings: collectHeadings(lines, title),
    // The H1 is rendered by the page itself, so the body starts after it.
    body: lines.slice(first + 1).join("\n"),
  }
}

/** First prose paragraph, flattened and trimmed to a meta-description length. */
function describe(lines: string[]) {
  const para: string[] = []
  let inFence = false
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    if (inFence) continue
    const t = line.trim()
    if (!t) {
      if (para.length) break
      continue
    }
    if (/^(#|>|[-*+]\s|\d+\.\s|\||<|```|---)/.test(t)) {
      if (para.length) break
      continue
    }
    para.push(t)
  }
  const text = plainText(para.join(" "))
  if (text.length <= 160) return text
  return `${text.slice(0, 157).replace(/\s+\S*$/, "")}…`
}

/** h2 and h3 headings, with the same ids rehype-slug gives them. */
function collectHeadings(lines: string[], title: string): Heading[] {
  const slugger = new GithubSlugger()
  slugger.slug(title)
  const headings: Heading[] = []
  let inFence = false
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    if (inFence) continue
    const m = line.match(/^(#{2,6})\s+(.+?)\s*#*$/)
    if (!m) continue
    const text = plainText(m[2])
    const id = slugger.slug(text)
    const depth = m[1].length
    if (depth === 2 || depth === 3) headings.push({ depth, text, id })
  }
  return headings
}

function plainText(md: string) {
  return (
    md
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/`/g, "")
      // Emphasis markers only: underscores inside words (asset_type) stay.
      .replace(/\*\*|__|~~/g, "")
      .replace(/(^|\W)[*_](?=\S)|(?<=\S)[*_](?=\W|$)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .trim()
  )
}
