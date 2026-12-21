import { stats } from "@/content"
import { CountUp } from "./count-up"

/** Key numbers in a hairline-divided strip. */
export function Stats({ hookCount }: { hookCount: number }) {
  const items = [
    { value: String(hookCount), label: "Documented hooks for accounts, payments, DEX and Soroban" },
    ...stats,
  ]

  return (
    <section aria-label="use-stellar in numbers" className="border-t border-line">
      <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-4">
        {items.map(s => (
          <div
            key={s.label}
            className="reveal flex flex-col-reverse gap-3 bg-white px-5 py-10 md:px-8 md:py-12"
          >
            <dt className="max-w-[24ch] text-sm leading-snug text-muted">{s.label}</dt>
            <dd className="text-4xl font-semibold tracking-[-0.04em] md:text-5xl">
              <CountUp value={s.value} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
