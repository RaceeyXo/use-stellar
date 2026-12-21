"use client"

import { useEffect, useState } from "react"
import type { Heading } from "@/lib/docs"

/** "On this page" list. Highlights the heading nearest the top of the viewport. */
export function Toc({ headings }: { headings: Heading[] }) {
  const [active, setActive] = useState<string | undefined>(headings[0]?.id)

  useEffect(() => {
    const els = headings
      .map(h => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null)
    if (els.length === 0) return

    const observer = new IntersectionObserver(
      entries => {
        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      // A band just under the sticky header counts as "current".
      { rootMargin: "-120px 0px -70% 0px" }
    )
    els.forEach(el => observer.observe(el))
    return () => observer.disconnect()
  }, [headings])

  if (headings.length === 0) return null

  return (
    <nav aria-label="On this page">
      <p className="text-xs font-medium text-muted">On this page</p>
      <ul className="mt-3 space-y-1 border-l border-line">
        {headings.map(h => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              className={`-ml-px block border-l py-1 text-[13px] leading-snug transition ${h.depth === 3 ? "pl-6" : "pl-3"} ${
                active === h.id
                  ? "border-accent text-ink"
                  : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
