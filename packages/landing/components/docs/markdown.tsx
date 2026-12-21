import rehypeShikiFromHighlighter from "@shikijs/rehype/core"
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
    h1: ({ children, id }) => <h2 id={id}>{children}</h2>,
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
