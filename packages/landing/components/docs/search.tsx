"use client"

import { ArrowElbowDownLeft, FileText, Hash, MagnifyingGlass } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react"
import { searchDocs, type SearchablePage, type SearchHit } from "@/lib/search"

const OPEN_EVENT = "docs-search:open"

/** Opens the search dialog from anywhere: a button, a link, a shortcut. */
export function openDocsSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

/** A search field look-alike that opens the dialog. */
export function SearchTrigger({
  className = "",
  compact = false,
}: {
  className?: string
  compact?: boolean
}) {
  const mac = useIsMac()

  if (compact) {
    return (
      <button
        type="button"
        onClick={openDocsSearch}
        aria-label="Search docs"
        className={`grid size-9 place-items-center rounded-lg text-muted transition hover:bg-wash hover:text-ink ${className}`}
      >
        <MagnifyingGlass size={17} />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={openDocsSearch}
      className={`flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-white pr-2 pl-3 text-left text-sm text-muted transition hover:border-ink/20 ${className}`}
    >
      <MagnifyingGlass size={15} />
      <span className="flex-1">Search docs</span>
      <kbd className="rounded border border-line bg-wash px-1.5 font-mono text-[11px]">
        {mac ? "⌘" : "Ctrl "}K
      </kbd>
    </button>
  )
}

/**
 * The search dialog. Mounted once in the docs layout. The index (titles,
 * headings, summaries of every page) loads on first open, not with each page.
 */
export function SearchDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState<SearchablePage[]>()
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const restoreFocus = useRef<HTMLElement | null>(null)
  const listId = useId()

  const show = useCallback(() => {
    restoreFocus.current = document.activeElement as HTMLElement | null
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    restoreFocus.current?.focus?.()
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault()
        show()
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener(OPEN_EVENT, show)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener(OPEN_EVENT, show)
    }
  }, [show])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    inputRef.current?.select()
    if (index || failed) return
    fetch("/docs/search.json")
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: SearchablePage[]) => setIndex(data))
      .catch(() => setFailed(true))
  }, [open, index, failed])

  // Keep the page behind still while the dialog is open.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  const hits: SearchHit[] = index ? searchDocs(index, query, 20) : []

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  function go(hit: SearchHit) {
    setOpen(false)
    setQuery("")
    router.push(hit.heading ? `${hit.page.href}#${hit.heading.id}` : hit.page.href)
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive(i => Math.min(i + 1, hits.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive(i => Math.max(i - 1, 0))
    } else if (e.key === "Enter" && hits[active]) {
      e.preventDefault()
      go(hits[active])
    } else if (e.key === "Escape") {
      e.preventDefault()
      close()
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 px-4 pt-[12vh] backdrop-blur-sm">
      <div aria-hidden className="absolute inset-0" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search docs"
        className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <MagnifyingGlass size={18} className="shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onInputKey}
            placeholder="Search hooks, guides, error codes…"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
          <kbd className="shrink-0 rounded border border-line bg-wash px-1.5 font-mono text-[11px] text-muted">
            Esc
          </kbd>
        </div>

        <div className="max-h-[min(60vh,480px)] overflow-y-auto p-2">
          {failed && (
            <p className="p-4 text-sm text-muted">
              Search could not load. Reload the page and try again.
            </p>
          )}
          {!failed && !index && <p className="p-4 text-sm text-muted">Loading…</p>}
          {index && !query.trim() && (
            <Suggestions
              onPick={q => {
                setQuery(q)
                setActive(0)
                inputRef.current?.focus()
              }}
            />
          )}
          {index && query.trim() && hits.length === 0 && (
            <p className="p-4 text-sm text-muted">
              Nothing matches &ldquo;{query}&rdquo;. Try a hook name such as{" "}
              <code className="font-mono">useSendPayment</code> or a topic such as{" "}
              <em>trustline</em>.
            </p>
          )}
          {hits.length > 0 && (
            <ul ref={listRef} id={listId} role="listbox" aria-label="Results">
              {hits.map((hit, i) => {
                const code = /^use[A-Z]|^create[A-Z]/.test(hit.page.title)
                return (
                  <li
                    key={hit.page.href + (hit.heading?.id ?? "")}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(hit)}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 ${
                      i === active ? "bg-accent-wash" : ""
                    }`}
                  >
                    {hit.heading ? (
                      <Hash size={16} className="mt-0.5 shrink-0 text-muted" />
                    ) : (
                      <FileText size={16} className="mt-0.5 shrink-0 text-muted" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span
                          className={`truncate text-sm font-medium text-ink ${code ? "font-mono text-[13px]" : ""}`}
                        >
                          {hit.page.title}
                          {hit.heading && (
                            <span className="font-sans font-normal text-muted">
                              {" "}
                              › {hit.heading.text}
                            </span>
                          )}
                        </span>
                        <span className="ml-auto shrink-0 text-[11px] text-muted">
                          {hit.page.section}
                        </span>
                      </span>
                      {hit.page.description && (
                        <span className="mt-0.5 line-clamp-1 text-[13px] text-muted">
                          {hit.page.description}
                        </span>
                      )}
                    </span>
                    {i === active && (
                      <ArrowElbowDownLeft size={14} className="mt-1 shrink-0 text-accent" />
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-line bg-wash px-4 py-2 text-[11px] text-muted">
          <span>
            <kbd className="font-mono">↑↓</kbd> to move
          </span>
          <span>
            <kbd className="font-mono">Enter</kbd> to open
          </span>
          <span className="ml-auto">
            Shortcut: <kbd className="font-mono">/</kbd>
          </span>
        </div>
      </div>
    </div>
  )
}

const SUGGESTIONS = [
  "useWallet",
  "useSendPayment",
  "useBalance",
  "trustline",
  "Soroban",
  "error codes",
  "Next.js",
]

function Suggestions({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="p-3">
      <p className="text-xs font-medium text-muted">Try</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {SUGGESTIONS.map(s => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className="rounded-full border border-line px-3 py-1 text-[13px] text-ink-soft transition hover:border-accent hover:text-accent"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The shortcut hint shows ⌘ on Apple devices. The server render assumes a Mac. */
function useIsMac() {
  return useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => true
  )
}
