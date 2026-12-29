import Link from "next/link"
import { GithubLogo, TelegramLogo, XLogo } from "@phosphor-icons/react/dist/ssr"
import { frameworks } from "@/content"
import { routes, site } from "@/lib/site"
import { Logo } from "./logo"

const columns = [
  {
    title: "Docs",
    links: [
      { label: "Introduction", href: routes.introduction },
      { label: "Use with AI", href: routes.ai },
      { label: "Quickstart", href: routes.quickstart },
      { label: "Guides", href: routes.guides },
      { label: "Hooks", href: routes.hooks },
    ],
  },
  {
    title: "Packages",
    links: frameworks.map(f => ({ label: f.pkg, href: `https://www.npmjs.com/package/${f.pkg}` })),
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: site.repo },
      { label: "Telegram", href: site.telegram },
      { label: "X", href: site.x },
      { label: "Issues", href: `${site.repo}/issues` },
      { label: "Changelog", href: site.changelog },
    ],
  },
]

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-16 sm:grid-cols-3 md:grid-cols-[1.4fr_repeat(3,1fr)] md:px-8">
        <div className="max-w-xs sm:col-span-3 md:col-span-1">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">
            React hooks for the Stellar network. Open source under Apache-2.0.
          </p>
          <div className="mt-5 flex items-center gap-1.5 text-ink-soft">
            {[
              { label: "use-stellar on GitHub", href: site.repo, Icon: GithubLogo },
              { label: "use-stellar on Telegram", href: site.telegram, Icon: TelegramLogo },
              { label: "use-stellar on X", href: site.x, Icon: XLogo },
            ].map(({ label, href, Icon }) => (
              <a
                key={label}
                href={href}
                aria-label={label}
                className="grid size-10 place-items-center rounded-lg transition hover:bg-wash hover:text-ink"
              >
                <Icon size={20} />
              </a>
            ))}
          </div>
        </div>
        {columns.map(col => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-sm font-medium">{col.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              {col.links.map(link => (
                <li key={link.label}>
                  <Link href={link.href} className="transition hover:text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto max-w-[1200px] overflow-hidden px-5 md:px-8" aria-hidden>
        <p className="translate-y-[20%] text-center text-[clamp(4rem,17vw,13.5rem)] leading-none font-semibold tracking-[-0.06em] text-wash select-none">
          use-stellar
        </p>
      </div>
    </footer>
  )
}
