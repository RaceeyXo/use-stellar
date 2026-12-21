import { ArrowRight, Check, CheckCircle, CircleNotch } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { CodePanel } from "@/components/code-panel"
import { Section, SectionHeading } from "@/components/section"
import { featureSnippets, features, wallets, type FeatureKey } from "@/content"

// Six cells on a six-column grid: 4+2, 2+4, 3+3.
const span: Record<FeatureKey, string> = {
  wallet: "md:col-span-4",
  cache: "md:col-span-2",
  payments: "md:col-span-2",
  soroban: "md:col-span-4",
  ssr: "md:col-span-3",
  types: "md:col-span-3",
}

export function Features() {
  return (
    <Section id="features" label="Features">
      <SectionHeading eyebrow="Everything included" title="It starts with a hook.">
        State, caching and wallet plumbing are handled for you, so every component reads like the
        feature it ships.
      </SectionHeading>

      <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-6">
        {features.map(f => (
          <article
            key={f.key}
            className={`reveal flex flex-col gap-8 bg-white p-6 md:p-8 ${span[f.key]}`}
          >
            <div>
              <p className="font-mono text-xs text-muted">{f.hook}</p>
              <h3 className="mt-2 text-xl font-semibold tracking-tight">
                <Link
                  href={f.href}
                  className="group inline-flex items-center gap-2 hover:text-accent"
                >
                  {f.title}
                  <ArrowRight
                    size={16}
                    className="-translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100"
                  />
                </Link>
              </h3>
              <p className="mt-2 max-w-[48ch] leading-relaxed text-ink-soft">{f.body}</p>
            </div>
            <div className="mt-auto">
              <FeatureVisual k={f.key} />
            </div>
          </article>
        ))}
      </div>
    </Section>
  )
}

function FeatureVisual({ k }: { k: FeatureKey }) {
  switch (k) {
    case "wallet":
      return (
        <ul
          className="flex flex-wrap gap-2 rounded-xl bg-accent-wash p-5"
          aria-label="Supported wallets"
        >
          {wallets.map((w, i) => (
            <li
              key={w}
              className={`inline-flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-sm ${
                i === 0 ? "border-accent text-accent" : "border-line text-ink-soft"
              }`}
            >
              {w}
              {i === 0 && <Check size={13} weight="bold" aria-label="connected" />}
            </li>
          ))}
        </ul>
      )
    case "cache":
      return (
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl bg-wash p-5">
          <ul className="space-y-2 font-mono text-xs">
            {["useBalance()", "useAccount()", "usePayments()"].map(h => (
              <li key={h} className="rounded-md border border-line bg-white px-2 py-1">
                {h}
              </li>
            ))}
          </ul>
          <div className="h-[72px] border-y border-r border-dashed border-ink/25" aria-hidden />
          <p className="rounded-lg bg-ink px-3 py-2 text-center text-xs text-white">
            Horizon
            <span className="block text-lg font-semibold">1 call</span>
          </p>
        </div>
      )
    case "payments":
      return (
        <ol className="space-y-2 rounded-xl bg-wash p-5 text-sm">
          {[
            { label: "Build", state: "done" },
            { label: "Sign", state: "done" },
            { label: "Submit", state: "loading" },
          ].map(step => (
            <li
              key={step.label}
              className="flex items-center gap-2.5 rounded-lg border border-line bg-white px-3 py-2"
            >
              {step.state === "done" ? (
                <CheckCircle size={18} weight="fill" className="text-accent" />
              ) : (
                <CircleNotch
                  size={18}
                  className="animate-spin text-muted motion-reduce:animate-none"
                />
              )}
              {step.label}
              <span className="ml-auto font-mono text-xs text-muted">{step.state}</span>
            </li>
          ))}
        </ol>
      )
    default:
      return <CodePanel code={featureSnippets[k]} className="bg-wash" />
  }
}
