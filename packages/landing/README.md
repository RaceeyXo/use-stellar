# @use-stellar/landing

The use-stellar website: the landing page at `/` and the docs at `/docs`, built
with Next.js 16 and Tailwind CSS v4. Every docs page is generated at build time
from the markdown in the repo's top-level `docs/` folder.

## Develop

```bash
pnpm dev:landing          # from the repo root, http://localhost:3100
pnpm --filter @use-stellar/landing typecheck
pnpm --filter @use-stellar/landing lint
```

## Where to edit

| What                         | Where                                         |
| ---------------------------- | --------------------------------------------- |
| Landing copy, stats, FAQ     | `content.ts`                                  |
| Docs pages                   | `docs/` at the repo root (no change here)     |
| Docs sections and their order | `SECTIONS` in `lib/docs.ts`                  |
| Colours, fonts, animations   | `app/globals.css`                             |
| Site URL, repo links         | `lib/site.ts`                                 |

A docs page needs a leading `# Title`. Files without one are skipped, with a
warning in the build log.

## Deploy on Vercel

1. Import the GitHub repo in Vercel.
2. Set **Root Directory** to `packages/landing`. Leave "Include files outside
   the root directory" on: the build reads `../../docs`.
3. Deploy. `vercel.json` sets the install command (only this package's
   dependencies) and skips builds when neither this package nor `docs/` changed.

Canonical URLs, the sitemap and social cards use the Vercel production domain
automatically. After adding a custom domain, set `NEXT_PUBLIC_SITE_URL` (for
example `https://use-stellar.dev`) in the project's environment variables.
