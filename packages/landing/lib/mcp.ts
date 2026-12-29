import { getAllDocs, SECTIONS, sectionTitle, toLlmMarkdown, type Doc } from "./docs"
import { searchDocs } from "./search"
import { absoluteUrl, site } from "./site"

/**
 * A read-only Model Context Protocol server over the docs, spoken as
 * stateless JSON-RPC over Streamable HTTP (app/mcp/route.ts). No sessions,
 * no server-sent events: every request gets one JSON response, which the
 * spec allows and every current client accepts.
 */

/** Newest first. A client asking for one of these gets it back; anything else gets the newest. */
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]

type JsonRpcId = string | number | null
type JsonRpcRequest = {
  jsonrpc: "2.0"
  id?: JsonRpcId
  method: string
  params?: Record<string, unknown>
}
type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId; result: unknown }
  | { jsonrpc: "2.0"; id: JsonRpcId; error: { code: number; message: string } }

const SECTION_IDS = SECTIONS.map(s => s.id)

const TOOLS = [
  {
    name: "search_docs",
    title: "Search the use-stellar docs",
    description:
      "Search the use-stellar documentation (React hooks, Vue composables, Svelte, React Native, guides) by hook name or topic. Returns the best-matching pages with their paths; read one with get_doc.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            'A hook name ("useSendPayment") or topic ("trustline", "SEP-10", "error codes").',
        },
        section: {
          type: "string",
          enum: SECTION_IDS,
          description: 'Only search one section, e.g. "vue" for Vue composables.',
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 20,
          description: "Results to return (default 8).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_doc",
    title: "Read a use-stellar docs page",
    description:
      'Read one docs page as markdown. Accepts a path ("hooks/use-balance"), a docs URL, or a React hook name ("useBalance"). Prefix a hook name with "vue/" for the Vue composable.',
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description:
            'e.g. "hooks/use-send-payment", "guides/ssr", "useWallet", "vue/useBalance".',
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_docs",
    title: "List use-stellar docs pages",
    description:
      "List every docs page with its path and one-line summary, optionally for one section. Use it to see what exists before reading pages.",
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", enum: SECTION_IDS, description: "Only list one section." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
]

const INSTRUCTIONS = `Documentation for use-stellar (${site.url}), React hooks for the Stellar network with Vue, Svelte and React Native adapters. Search with search_docs, then read pages with get_doc before writing code: hook options and return values are documented per page. Amounts are decimal strings, and every hook must render inside <StellarProvider>.`

const docPath = (d: Doc) => `${d.section}/${d.name}`

/** Handles one parsed request body (an object or a batch). Returns null when nothing needs a reply. */
export function handleMcp(body: unknown): JsonRpcResponse | JsonRpcResponse[] | null {
  if (Array.isArray(body)) {
    const out = body.map(handleOne).filter((r): r is JsonRpcResponse => r !== null)
    return out.length ? out : null
  }
  return handleOne(body)
}

function handleOne(msg: unknown): JsonRpcResponse | null {
  if (!msg || typeof msg !== "object" || (msg as JsonRpcRequest).jsonrpc !== "2.0") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }
  }
  const req = msg as JsonRpcRequest
  // A notification, or a response to something we never sent: no reply.
  if (req.id === undefined || typeof req.method !== "string") return null

  const ok = (result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id: req.id!, result })
  const fail = (code: number, message: string): JsonRpcResponse => ({
    jsonrpc: "2.0",
    id: req.id!,
    error: { code, message },
  })

  switch (req.method) {
    case "initialize": {
      const asked = req.params?.protocolVersion
      return ok({
        protocolVersion:
          typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked)
            ? asked
            : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "use-stellar-docs", title: "use-stellar docs", version: site.version },
        instructions: INSTRUCTIONS,
      })
    }
    case "ping":
      return ok({})
    case "tools/list":
      return ok({ tools: TOOLS })
    case "tools/call": {
      const name = req.params?.name
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>
      if (typeof name !== "string" || !TOOLS.some(t => t.name === name)) {
        return fail(-32602, `Unknown tool: ${String(name)}`)
      }
      try {
        return ok({ content: [{ type: "text", text: callTool(name, args) }] })
      } catch (e) {
        // Bad arguments are a tool error the model can read and correct.
        return ok({ content: [{ type: "text", text: (e as Error).message }], isError: true })
      }
    }
    // Asked for even though the server does not advertise them: answer empty.
    case "resources/list":
      return ok({ resources: [] })
    case "prompts/list":
      return ok({ prompts: [] })
    default:
      return fail(-32601, `Method not found: ${req.method}`)
  }
}

function callTool(name: string, args: Record<string, unknown>): string {
  if (name === "search_docs") {
    const query = typeof args.query === "string" ? args.query.trim() : ""
    if (!query) throw new Error("search_docs needs a non-empty `query`.")
    const section = optionalSection(args.section)
    const limit = Math.min(Math.max(Number(args.limit) || 8, 1), 20)
    const docs = getAllDocs().filter(d => !section || d.section === section)
    const hits = searchDocs(
      docs.map(d => ({
        title: d.title,
        href: d.href,
        section: sectionTitle(d.section),
        description: d.description,
        headings: d.headings,
        body: d.body,
      })),
      query,
      limit
    )
    if (hits.length === 0) {
      return `No page matches "${query}". Try a hook name (useSendPayment), a broader topic, or list_docs to browse.`
    }
    return hits
      .map((h, i) => {
        const doc = docs.find(d => d.href === h.page.href)!
        const lines = [`${i + 1}. ${h.page.title} (${h.page.section}): path "${docPath(doc)}"`]
        if (h.heading)
          lines.push(
            `   Section: ${h.heading.text} (${absoluteUrl(`${doc.href}#${h.heading.id}`)})`
          )
        if (h.page.description) lines.push(`   ${h.page.description}`)
        return lines.join("\n")
      })
      .join("\n")
      .concat(
        '\n\nRead a page with get_doc, e.g. {"path": "' +
          docPath(docs.find(d => d.href === hits[0].page.href)!) +
          '"}.'
      )
  }

  if (name === "get_doc") {
    const path = typeof args.path === "string" ? args.path : ""
    const doc = resolveDoc(path)
    if (!doc) {
      throw new Error(
        `No docs page at "${path}". Use search_docs to find one, or list_docs to see every path.`
      )
    }
    return toLlmMarkdown(doc)
  }

  // list_docs
  const section = optionalSection(args.section)
  return SECTIONS.filter(s => !section || s.id === section)
    .map(s => {
      const pages = getAllDocs().filter(d => d.section === s.id)
      if (pages.length === 0) return ""
      return [
        `## ${s.title}`,
        ...pages.map(
          d => `- ${d.title}: "${docPath(d)}"${d.description ? ` — ${d.description}` : ""}`
        ),
      ].join("\n")
    })
    .filter(Boolean)
    .join("\n\n")
    .concat(`\n\nFull text of every page: ${absoluteUrl("/llms-full.txt")}`)
}

function optionalSection(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined
  if (typeof value === "string" && (SECTION_IDS as string[]).includes(value)) return value
  throw new Error(`Unknown section "${String(value)}". Use one of: ${SECTION_IDS.join(", ")}.`)
}

/** "hooks/use-balance", "/docs/hooks/use-balance.md", a full URL, "useBalance" or "vue/useBalance". */
export function resolveDoc(input: string): Doc | undefined {
  let p = input.trim()
  if (!p) return undefined
  p = p.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]+/i, "") // origin
  p = p
    .replace(/[#?].*$/, "")
    .replace(/\.md$/, "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/^docs\//, "")

  const docs = getAllDocs()
  const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()

  const [first, second] = p.split("/")
  if (second !== undefined) {
    return (
      docs.find(d => d.section === first && d.name === second) ??
      docs.find(d => d.section === first && d.name === kebab(second))
    )
  }
  const name = kebab(first)
  return (
    docs.find(d => d.section === "hooks" && d.name === name) ??
    docs.find(d => d.name === name) ??
    docs.find(d => d.title.toLowerCase() === first.toLowerCase())
  )
}
