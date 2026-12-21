import { Plus } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { Section } from "@/components/section"
import { faq } from "@/content"
import { routes } from "@/lib/site"

export function Faq() {
  return (
    <Section id="faq" label="Frequently asked questions">
      <div className="grid gap-12 md:grid-cols-[1fr_1.5fr]">
        <div className="reveal">
          <h2 className="text-3xl leading-[1.08] font-semibold tracking-[-0.035em] md:text-[2.75rem]">
            Questions, answered.
          </h2>
          <p className="mt-4 text-lg text-ink-soft">
            More in the{" "}
            <Link href={routes.docs} className="text-accent underline-offset-4 hover:underline">
              docs
            </Link>
            .
          </p>
        </div>

        <div className="reveal border-t border-line">
          {faq.map((item, i) => (
            <details key={item.q} open={i === 0} className="group border-b border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus
                  size={16}
                  className="shrink-0 text-muted transition group-open:rotate-45"
                  aria-hidden
                />
              </summary>
              <p className="-mt-1 max-w-[62ch] pb-6 leading-relaxed text-ink-soft">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  )
}
