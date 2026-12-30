"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { SearchTrigger } from "@/components/docs/search"
import type { NavSection } from "@/lib/docs"

const FADE = "2rem"

/** Fades whichever edges of the tab row have more tabs hidden past them. */
function fadeMask(left: boolean, right: boolean): string | undefined {
  if (!left && !right) return undefined
  const start = left ? `transparent, #000 ${FADE}` : "#000"
  const end = right ? `#000 calc(100% - ${FADE}), transparent` : "#000"
  return `linear-gradient(to right, ${start}, ${end})`
}

/** Top-level docs sections as tabs. Each opens the section's first page. */
export function DocsTabs({ nav }: { nav: NavSection[] }) {
  const pathname = usePathname()
  const navRef = useRef<HTMLElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const el = navRef.current
    if (!el) return
    const update = () => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    // Bring the current section's tab into view on narrow screens.
    el.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "center",
    })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener("scroll", update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener("scroll", update)
    }
  }, [pathname])

  const mask = fadeMask(edges.left, edges.right)

  return (
    <div className="mx-auto flex h-12 max-w-[1400px] items-center pr-2 md:pr-4">
      <nav
        ref={navRef}
        aria-label="Docs sections"
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        className="flex h-full min-w-0 flex-1 gap-1 overflow-x-auto px-3 [scrollbar-width:none] md:px-5 [&::-webkit-scrollbar]:hidden"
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
