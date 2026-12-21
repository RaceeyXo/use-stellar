import Link from "next/link"
import { Section, SectionHeading } from "@/components/section"
import { hookGroups } from "@/content"
import type { NavSection } from "@/lib/docs"

/** Every documented hook, grouped, each linking to its docs page. */
export function HookIndex({ hooks }: { hooks: NavSection["pages"] }) {
  const bySlug = new Map(hooks.map(h => [h.href.split("/").pop()!, h]))
  const grouped = new Set(hookGroups.flatMap(g => g.slugs))

  const groups = hookGroups.map(g => ({
    name: g.name,
    pages: g.slugs.flatMap(slug => bySlug.get(slug) ?? []),
  }))
  // Hooks documented after this list was written still show up.
  const rest = hooks.filter(h => !grouped.has(h.href.split("/").pop()!))
  if (rest.length) groups.push({ name: "More", pages: rest })

  return (
    <Section id="hooks" label="Hook reference">
      <SectionHeading eyebrow="Reference" title={`${hooks.length} hooks. Every Stellar primitive.`}>
        Accounts, payments, the DEX, anchors, SEP-10 and Soroban, each with its own docs page.
      </SectionHeading>

      <div className="reveal mt-14 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
        {groups.map(g => (
          <div key={g.name} className="bg-white p-6">
            <h3 className="text-sm font-medium">{g.name}</h3>
            <ul className="mt-4 space-y-2">
              {g.pages.map(h => (
                <li key={h.href}>
                  <Link
                    href={h.href}
                    className="font-mono text-[13px] text-ink-soft transition hover:text-accent"
                  >
                    {h.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  )
}
