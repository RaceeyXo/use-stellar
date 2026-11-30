import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr"
import Image from "next/image"
import Link from "next/link"
import { Section, SectionHeading } from "@/components/section"
import { frameworks } from "@/content"

export function Frameworks() {
  return (
    <Section id="frameworks" label="Supported frameworks">
      <SectionHeading title="Wherever your frontend lives.">
        One runtime under three packages. The hooks keep the same names and options everywhere.
      </SectionHeading>

      <ul className="reveal mt-14 divide-y divide-line border-y border-line">
        {frameworks.map((f) => (
          <li key={f.name}>
            <Link
              href={f.href}
              className="group grid items-center gap-x-8 gap-y-2 py-6 md:grid-cols-[200px_260px_1fr_auto]"
            >
              <span className="flex items-center gap-3 text-lg font-semibold tracking-tight">
                <Image src={f.logo} alt="" width={22} height={22} />
                {f.name}
              </span>
              <code className="font-mono text-sm text-accent">{f.pkg}</code>
              <span className="text-ink-soft">{f.body}</span>
              <ArrowUpRight
                size={18}
                className="hidden text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink md:block"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}
