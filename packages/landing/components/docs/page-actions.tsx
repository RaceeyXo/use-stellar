"use client"

import { CaretDown, Check, Copy, FileMd, OpenAiLogo, Sparkle } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"

type Props = {
  /** The page as standalone markdown, links made absolute. */
  markdown: string
  /** Absolute URL of the page's .md version. */
  markdownUrl: string
}

/**
 * "Copy page" plus a menu: the page as markdown, or handed straight to an
 * assistant. Built for pasting a page into a chat or an agent's context.
 */
export function PageActions({ markdown, markdownUrl }: Props) {
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
    } catch {
      // Clipboard blocked: the .md link in the menu still works.
    }
    setOpen(false)
  }

  const prompt = `Read ${markdownUrl} so I can ask questions about it.`
  const items = [
    {
      label: "Copy page",
      hint: "Markdown, for an LLM or agent",
      icon: Copy,
      onClick: copy,
    },
    { label: "View as Markdown", hint: "Plain text of this page", icon: FileMd, href: markdownUrl },
    {
      label: "Open in Claude",
      hint: "Ask questions about this page",
      icon: Sparkle,
      href: `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
    },
    {
      label: "Open in ChatGPT",
      hint: "Ask questions about this page",
      icon: OpenAiLogo,
      href: `https://chatgpt.com/?hints=search&q=${encodeURIComponent(prompt)}`,
    },
  ]

  return (
    <div ref={root} className="relative inline-flex">
      <button
        type="button"
        onClick={copy}
        className="inline-flex h-8 items-center gap-1.5 rounded-l-lg border border-line bg-white px-3 text-[13px] text-ink-soft transition hover:bg-wash hover:text-ink"
      >
        {copied ? <Check size={14} weight="bold" className="text-accent" /> : <Copy size={14} />}
        {copied ? "Copied" : "Copy page"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More page actions"
        className="inline-flex h-8 items-center rounded-r-lg border border-l-0 border-line bg-white px-2 text-muted transition hover:bg-wash hover:text-ink"
      >
        <CaretDown size={12} weight="bold" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-white p-1 shadow-xl"
        >
          {items.map(({ label, hint, icon: Icon, href, onClick }) => {
            const body = (
              <>
                <Icon size={16} className="mt-0.5 shrink-0 text-muted" />
                <span>
                  <span className="block text-sm text-ink">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
              </>
            )
            const cls =
              "flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-wash"
            return href ? (
              <a
                key={label}
                role="menuitem"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className={cls}
              >
                {body}
              </a>
            ) : (
              <button key={label} role="menuitem" type="button" onClick={onClick} className={cls}>
                {body}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
