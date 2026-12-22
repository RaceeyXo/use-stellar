import { GithubLogo, TelegramLogo, XLogo } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { routes, site } from "@/lib/site"
import { ButtonLink } from "./button-link"
import { Logo } from "./logo"

const nav = [
  { label: "Docs", href: routes.docs },
  { label: "Guides", href: routes.guides },
  { label: "Hooks", href: routes.hooks },
  { label: "Changelog", href: site.changelog },
]

/** `wide` matches the 1400px docs grid; the landing page uses its 1200px frame. */
export function SiteHeader({ wide = false }: { wide?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/85 backdrop-blur-md">
      <div
        className={`mx-auto flex h-16 items-center gap-8 px-5 md:px-8 ${wide ? "max-w-[1400px]" : "max-w-[1200px]"}`}
      >
        <Logo />
        <nav
          aria-label="Primary"
          className="hidden items-center gap-6 text-sm text-ink-soft md:flex"
        >
          {nav.map(item => (
            <Link key={item.label} href={item.href} className="transition hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <Link
            href={routes.docs}
            className="px-1 text-sm text-ink-soft min-[360px]:px-2 md:hidden"
          >
            Docs
          </Link>
          <a
            href={site.repo}
            aria-label="use-stellar on GitHub"
            className="hidden size-10 min-[360px]:grid place-items-center rounded-lg text-ink-soft transition hover:bg-wash hover:text-ink"
          >
            <GithubLogo size={20} />
          </a>
          <a
            href={site.telegram}
            aria-label="use-stellar on Telegram"
            className="hidden size-10 sm:grid place-items-center rounded-lg text-ink-soft transition hover:bg-wash hover:text-ink"
          >
            <TelegramLogo size={20} />
          </a>
          <a
            href={site.x}
            aria-label="use-stellar on X"
            className="hidden size-10 sm:grid place-items-center rounded-lg text-ink-soft transition hover:bg-wash hover:text-ink"
          >
            <XLogo size={20} />
          </a>
          <ButtonLink href={routes.quickstart}>Get started</ButtonLink>
        </div>
      </div>
    </header>
  )
}
