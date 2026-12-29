import {
  ArrowRight,
  Books,
  Code,
  DeviceMobile,
  FileCode,
  Lightning,
  Plugs,
  Robot,
  RocketLaunch,
  TreeStructure,
} from "@phosphor-icons/react/dist/ssr"
import type { Metadata } from "next"
import Link from "next/link"
import { SearchTrigger } from "@/components/docs/search"
import { getNav, type SectionId } from "@/lib/docs"
import { routes, site } from "@/lib/site"

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Guides, hook reference and framework adapters for use-stellar: wallets, payments, the DEX, anchors and Soroban contracts on Stellar.",
  alternates: { canonical: routes.docs },
}

const ICONS: Record<SectionId, typeof Books> = {
  "getting-started": RocketLaunch,
  guides: Books,
  hooks: Code,
  vue: TreeStructure,
  "react-native": DeviceMobile,
  svelte: Lightning,
  reference: FileCode,
}

const POPULAR = [
  { title: "useWallet", href: "/docs/hooks/use-wallet", code: true },
  { title: "useBalance", href: "/docs/hooks/use-balance", code: true },
  { title: "useSendPayment", href: "/docs/hooks/use-send-payment", code: true },
  { title: "useSorobanContract", href: "/docs/hooks/use-soroban-contract", code: true },
  { title: "Error handling", href: "/docs/guides/error-handling", code: false },
  { title: "SSR and Next.js", href: "/docs/guides/ssr", code: false },
]

export default function DocsHome() {
  const nav = getNav()

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10 md:px-12 md:py-14">
      <p className="font-mono text-xs text-accent">Documentation</p>
      <h1 className="mt-3 text-4xl leading-tight font-semibold tracking-[-0.035em] md:text-5xl">
        Build on Stellar with hooks
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-ink-soft">
        Everything you need to connect wallets, read accounts, send payments, trade on the DEX and
        call Soroban contracts from React, Vue, Svelte or React Native.
      </p>

      <div className="mt-8 grid max-w-2xl gap-3 sm:grid-cols-[1fr_auto]">
        <SearchTrigger className="h-11 text-[15px]" />
        <Link
          href={routes.quickstart}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-white transition hover:bg-accent-strong"
        >
          Quickstart <ArrowRight size={14} weight="bold" />
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Popular:</span>
        {POPULAR.map(p => (
          <Link
            key={p.href}
            href={p.href}
            className={`rounded-full border border-line px-3 py-1 text-ink-soft transition hover:border-accent hover:text-accent ${p.code ? "font-mono text-[13px]" : ""}`}
          >
            {p.title}
          </Link>
        ))}
      </div>

      <h2 className="mt-14 text-sm font-semibold tracking-wide text-ink uppercase">
        Browse by section
      </h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {nav.map(section => {
          const Icon = ICONS[section.id]
          return (
            <li key={section.id}>
              <Link
                href={section.pages[0].href}
                className="group flex h-full flex-col rounded-2xl border border-line p-5 transition hover:border-accent hover:shadow-sm"
              >
                <span className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-lg bg-accent-wash text-accent">
                    <Icon size={18} weight="duotone" />
                  </span>
                  <span className="font-semibold group-hover:text-accent">{section.title}</span>
                  <span className="ml-auto text-xs text-muted">
                    {section.pages.length} {section.pages.length === 1 ? "page" : "pages"}
                  </span>
                </span>
                <span className="mt-3 text-sm leading-relaxed text-ink-soft">{section.blurb}</span>
                {section.groups.length > 1 && (
                  <span className="mt-3 text-xs leading-relaxed text-muted">
                    {section.groups.map(g => g.title).join(" · ")}
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>

      <section className="mt-14 rounded-2xl border border-line bg-wash p-6 md:p-8">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-white text-accent ring-1 ring-line">
            <Robot size={18} weight="duotone" />
          </span>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">
            Building with an AI assistant?
          </h2>
        </div>
        <p className="mt-3 max-w-2xl text-ink-soft">
          Give your agent the docs directly. Every page has a <strong>Copy page</strong> button and
          a markdown version, and the whole site is available as plain text or through an MCP
          server.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <AiCard
            href="/llms.txt"
            title="llms.txt"
            body="An index of every page, for agents that browse."
            mono
          />
          <AiCard
            href="/llms-full.txt"
            title="llms-full.txt"
            body="All the docs in one file, to paste into a context window."
            mono
          />
          <AiCard
            href={routes.ai}
            title="MCP server"
            body="Search and read the docs from Claude, Cursor or VS Code."
            icon
          />
        </div>
      </section>

      <p className="mt-10 text-sm text-muted">
        Missing something?{" "}
        <a href={`${site.repo}/issues`} className="text-accent hover:underline">
          Open an issue
        </a>{" "}
        or ask in{" "}
        <a href={site.telegram} className="text-accent hover:underline">
          Telegram
        </a>
        .
      </p>
    </div>
  )
}

function AiCard({
  href,
  title,
  body,
  mono = false,
  icon = false,
}: {
  href: string
  title: string
  body: string
  mono?: boolean
  icon?: boolean
}) {
  const inner = (
    <>
      <span
        className={`flex items-center gap-2 font-medium text-ink group-hover:text-accent ${mono ? "font-mono text-sm" : ""}`}
      >
        {icon && <Plugs size={16} />}
        {title}
      </span>
      <span className="mt-1 block text-sm text-ink-soft">{body}</span>
    </>
  )
  const cls =
    "group block rounded-xl border border-line bg-white p-4 transition hover:border-accent"
  // Plain-text files are not Next routes: a normal link loads them as text.
  return href.endsWith(".txt") ? (
    <a href={href} className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  )
}
