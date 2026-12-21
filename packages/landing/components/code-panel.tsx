import type { BundledLanguage } from "shiki"
import { highlightCode } from "@/lib/highlight"
import { CopyButton } from "./copy-button"

type Props = {
  code: string
  lang?: BundledLanguage
  /** Shown in the panel's header bar, e.g. a file name. No header when omitted. */
  title?: string
  /** Right side of the header bar. Defaults to a copy button. */
  aside?: React.ReactNode
  className?: string
}

/** Server-highlighted code in a bordered panel. */
export async function CodePanel({ code, lang = "tsx", title, aside, className = "" }: Props) {
  const html = await highlightCode(code, lang)
  return (
    <figure
      className={`code-panel overflow-hidden rounded-xl border border-line bg-white ${className}`}
    >
      {title && (
        <figcaption className="flex h-10 items-center justify-between border-b border-line bg-wash pr-1.5 pl-4 font-mono text-xs text-muted">
          <span>{title}</span>
          {aside ?? <CopyButton text={code} />}
        </figcaption>
      )}
      {/* Shiki output from our own source strings, rendered at build time. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </figure>
  )
}
