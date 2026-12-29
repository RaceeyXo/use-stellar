"use client"

import { ArrowUpRight, CaretRight } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { SearchTrigger } from "@/components/docs/search"
import type { NavSection } from "@/lib/docs"

/**
 * The current section's pages, in titled groups for the long ones (hooks,
 * Vue). Groups fold; the one holding the current page starts open. Search
 * covers every section, so the sidebar stays short.
 */
export function DocsSidebar({ nav }: { nav: NavSection[] }) {
  const pathname = usePathname()
  const current = nav.find(s => s.pages.some(p => p.href === pathname)) ?? nav[0]

  return (
    <div className="px-4 py-6">
      <SearchTrigger />

      <nav aria-label={`${current.title} pages`} className="mt-6">
        <p className="px-3 text-xs font-semibold tracking-wide text-ink uppercase">
          {current.title}
        </p>
        <div className="mt-3 space-y-1">
          {current.groups.map((group, gi) =>
            group.title ? (
              <details
                key={group.title}
                open={group.pages.some(p => p.href === pathname) || undefined}
                className="group/g"
              >
                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-ink-soft transition hover:text-ink [&::-webkit-details-marker]:hidden">
                  <CaretRight
                    size={11}
                    weight="bold"
                    className="text-muted transition group-open/g:rotate-90"
                  />
                  {group.title}
                  <span className="ml-auto text-[11px] font-normal text-muted">
                    {group.pages.length}
                  </span>
                </summary>
                <PageList pages={group.pages} pathname={pathname} nested />
              </details>
            ) : (
              <PageList key={gi} pages={group.pages} pathname={pathname} />
            )
          )}
        </div>
      </nav>

      <div className="mt-8 border-t border-line pt-6">
        <p className="px-3 text-xs font-semibold tracking-wide text-ink uppercase">For AI tools</p>
        <ul className="mt-3 space-y-0.5 text-sm">
          <li>
            <Link
              href="/docs/getting-started/ai#mcp-server"
              className="block rounded-lg px-3 py-1.5 text-ink-soft transition hover:bg-wash hover:text-ink"
            >
              MCP server and setup
            </Link>
          </li>
          {[
            ["llms.txt", "/llms.txt"],
            ["llms-full.txt", "/llms-full.txt"],
          ].map(([label, href]) => (
            <li key={href}>
              <a
                href={href}
                className="flex items-center gap-1 rounded-lg px-3 py-1.5 font-mono text-[13px] text-ink-soft transition hover:bg-wash hover:text-ink"
              >
                {label} <ArrowUpRight size={12} className="text-muted" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function PageList({
  pages,
  pathname,
  nested = false,
}: {
  pages: NavSection["pages"]
  pathname: string
  nested?: boolean
}) {
  return (
    <ul
      className={`space-y-0.5 ${nested ? "mt-0.5 mb-2 ml-[18px] border-l border-line pl-2" : ""}`}
    >
      {pages.map(page => {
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
  )
}
