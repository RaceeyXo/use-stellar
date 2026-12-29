import rehypeShikiFromHighlighter from "@shikijs/rehype/core"
import { Info, Warning, Lightbulb } from "@phosphor-icons/react/dist/ssr"
import type { Element, ElementContent } from "hast"
import Link from "next/link"
import { MarkdownAsync, type Components } from "react-markdown"
import rehypeSlug from "rehype-slug"
import remarkGfm from "remark-gfm"
import { CopyButton } from "@/components/copy-button"
import { resolveDocLink } from "@/lib/docs"
import { CODE_THEME, getHighlighter } from "@/lib/highlight"

type Props = {
  source: string
  /** The page's path inside docs/, used to resolve relative links. */
  file: string
}

/** Renders a docs markdown file on the server: GFM, heading ids and Shiki highlighting. */
export async function Markdown({ source, file }: Props) {
  const highlighter = await getHighlighter()

  const components: Components = {
    a: ({ href = "", children }) => {
      const to = resolveDocLink(href, file)
      return to.startsWith("/") || to.startsWith("#") ? (
        <Link href={to}>{children}</Link>
      ) : (
        <a href={to} rel="noopener noreferrer">
          {children}
        </a>
      )
    },
    // The page renders the title as the only h1.
    h1: ({ children, id }) => (
      <Heading level={2} id={id}>
        {children}
      </Heading>
    ),
    h2: ({ children, id }) => (
      <Heading level={2} id={id}>
        {children}
      </Heading>
    ),
    h3: ({ children, id }) => (
      <Heading level={3} id={id}>
        {children}
      </Heading>
    ),
    blockquote: ({ node, children }) => {
      const kind = node ? calloutKind(textOf(node)) : "note"
      const Icon = CALLOUTS[kind].icon
      return (
        <aside className={`callout callout-${kind} not-prose`}>
          <Icon size={18} weight="duotone" className="callout-icon" aria-hidden />
          <div className="callout-body">{children}</div>
        </aside>
      )
    },
    pre: ({ node, children, ...props }) => {
      const lang = node ? languageOf(node) : undefined
      return (
        <figure className="code-panel not-prose my-6 overflow-hidden rounded-xl border border-line bg-white">
          <figcaption className="flex h-9 items-center justify-between border-b border-line bg-wash pr-1 pl-4 font-mono text-[11px] text-muted">
            <span>{lang ?? "text"}</span>
            <CopyButton text={node ? textOf(node).replace(/\n$/, "") : ""} />
          </figcaption>
          <pre {...props}>{children}</pre>
        </figure>
      )
    },
    table: ({ children }) => (
      <div className="not-prose my-6 overflow-x-auto rounded-xl border border-line">
        <table className="docs-table w-full text-left text-sm">{children}</table>
      </div>
    ),
  }

  return (
    <MarkdownAsync
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[
        rehypeSlug,
        [
          rehypeShikiFromHighlighter,
          highlighter,
          { theme: CODE_THEME, addLanguageClass: true, fallbackLanguage: "text" },
        ],
      ]}
      components={components}
    >
      {source}
    </MarkdownAsync>
  )
}

function languageOf(pre: Element) {
  const code = pre.children.find((c): c is Element => c.type === "element" && c.tagName === "code")
  // Shiki writes `class` as a string; remark writes `className` as an array.
  const raw = code?.properties.className ?? code?.properties.class
  const list = Array.isArray(raw) ? raw.map(String) : String(raw ?? "").split(/\s+/)
  return list.find(c => c.startsWith("language-"))?.slice("language-".length)
}

function textOf(node: ElementContent | Element): string {
  if (node.type === "text") return node.value
  if (node.type === "element") return node.children.map(textOf).join("")
  return ""
}

/** h2/h3 with a hover link to itself, so any section can be shared. */
function Heading({
  level,
  id,
  children,
}: {
  level: 2 | 3
  id?: string
  children: React.ReactNode
}) {
  const Tag = level === 2 ? "h2" : "h3"
  return (
    <Tag id={id} className="group/h relative">
      {children}
      {id && (
        <a
          href={`#${id}`}
          aria-label="Link to this section"
          className="heading-anchor ml-2 font-normal no-underline! opacity-0 transition group-hover/h:opacity-100 focus:opacity-100"
        >
          #
        </a>
      )}
    </Tag>
  )
}

const CALLOUTS = {
  note: { icon: Info },
  tip: { icon: Lightbulb },
  warning: { icon: Warning },
} as const

/** "> **Warning:** …" reads as a warning; "> **Tip:**" as a tip; the rest as notes. */
function calloutKind(text: string): keyof typeof CALLOUTS {
  const start = text.trim().slice(0, 40).toLowerCase()
  if (/^\[!(warning|caution|important)\]|^(warning|caution|danger|important)\b/.test(start))
    return "warning"
  if (/^\[!tip\]|^tip\b/.test(start)) return "tip"
  return "note"
}
