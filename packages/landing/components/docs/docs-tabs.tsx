"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { SearchTrigger } from "@/components/docs/search"
import type { NavSection } from "@/lib/docs"

/** Top-level docs sections as tabs. Each opens the section's first page. */
export function DocsTabs({ nav }: { nav: NavSection[] }) {
  const pathname = usePathname()

  return (
    <div className="mx-auto flex h-12 max-w-[1400px] items-center pr-2 md:pr-4">
      <nav
        aria-label="Docs sections"
        className="flex h-full min-w-0 flex-1 gap-1 overflow-x-auto px-3 [scrollbar-width:none] md:px-5"
      >
        {nav.map(section => {
          const active = pathname.startsWith(`/docs/${section.id}/`)
          return (
            <Link
              key={section.id}
              href={section.pages[0].href}
              aria-current={active ? "true" : undefined}
              className={`relative flex shrink-0 items-center px-3 text-sm transition ${
                active
                  ? "font-medium text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-accent"
                  : "text-muted hover:text-ink"
              }`}
            >
              {section.title}
            </Link>
          )
        })}
      </nav>
      {/* The sidebar holds the full search field from lg up. */}
      <SearchTrigger compact className="shrink-0 lg:hidden" />
    </div>
  )
}
