// Site-wide identity used by metadata, the sitemap and structured data.

const repo = "https://github.com/RaceeyXo/use-stellar"

/**
 * The canonical origin. NEXT_PUBLIC_SITE_URL wins (set it once you add a
 * custom domain); on Vercel the project's production domain is used, so
 * preview deployments still point canonical links at production.
 */
function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  return "http://localhost:3100"
}

export const site = {
  name: "use-stellar",
  url: siteUrl().replace(/\/$/, ""),
  title: "use-stellar: React hooks for the Stellar network",
  description:
    "Wallets, balances, payments and Soroban contracts as typed React hooks. The simplest way to build dApps on Stellar, with Vue and React Native support.",
  version: "0.2.3",
  repo,
  npm: "https://www.npmjs.com/package/use-stellar",
  /** Community chat for questions and contributors. */
  telegram: "https://t.me/usestellar",
  x: "https://x.com/UseStellarsdk",
  changelog: `${repo}/blob/main/CHANGELOG.md`,
  /** Where "Edit this page" links point for a file inside docs/. */
  editUrl: (file: string) => `${repo}/edit/main/docs/${file}`,
  /** Where links to non-doc repo files (source, changelog) resolve. */
  blobUrl: (file: string) => `${repo}/blob/main/${file}`,
} as const

export const routes = {
  home: "/",
  docs: "/docs",
  introduction: "/docs/getting-started/introduction",
  ai: "/docs/getting-started/ai",
  quickstart: "/docs/getting-started/quickstart",
  guides: "/docs/guides/wallets",
  hooks: "/docs/hooks/use-wallet",
} as const

export function absoluteUrl(path: string) {
  return `${site.url}${path}`
}
