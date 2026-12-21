"use client"

import { MagnifyingGlass } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useId, useState } from "react"
import type { NavSection } from "@/lib/docs"

/**
 * Pages of the current section, with a filter. Typing searches every section,
 * so a hook name finds its page from anywhere in the docs.
 */
export function DocsSidebar({ nav }: { nav: NavSection[] }) {
  const pathname = usePathname()
  const [query, setQuery] = useState("")
  const inputId = useId()

  const q = query.trim().toLowerCase()
  const current = nav.find(s => s.pages.some(p => p.href === pathname)) ?? nav[0]
  const sections = q
    ? nav
        .map(s => ({ ...s, pages: s.pages.filter(p => p.title.toLowerCase().includes(q)) }))
        .filter(s => s.pages.length > 0)
    : [current]

  return (
    <div className="px-4 py-6">
      <label htmlFor={inputId} className="sr-only">
        Filter pages
      </label>
      <div className="relative">
        <MagnifyingGlass
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Filter pages"
          className="h-9 w-full rounded-lg border border-line bg-white pr-3 pl-9 text-sm placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </div>

      <nav aria-label="Docs pages" className="mt-6 space-y-6">
        {sections.map(section => (
          <div key={section.id}>
            <p className="px-3 text-xs font-medium text-muted">{section.title}</p>
            <ul className="mt-2 space-y-0.5">
              {section.pages.map(page => {
                const active = page.href === pathname
                return (
                  <li key={page.href}>
                    <Link
                      href={page.href}
                      aria-current={active ? "page" : undefined}
                      className={`block rounded-lg px-3 py-1.5 text-sm transition ${page.code ? "font-mono text-[13px]" : ""} ${
                        active
                          ? "bg-accent-wash font-medium text-accent-strong"
                          : "text-ink-soft hover:bg-wash hover:text-ink"
                      }`}
                    >
                      {page.title}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        {sections.length === 0 && (
          <p className="px-3 text-sm text-muted">
            No page matches &ldquo;{query}&rdquo;. Try a hook name like{" "}
            <code className="font-mono">useBalance</code>.
          </p>
        )}
      </nav>
    </div>
  )
}
