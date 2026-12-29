import { ArrowLeft, ArrowRight, CaretDown, PencilSimple } from "@phosphor-icons/react/dist/ssr"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Markdown } from "@/components/docs/markdown"
import { PageActions } from "@/components/docs/page-actions"
import { Toc } from "@/components/docs/toc"
import { JsonLd } from "@/components/json-ld"
import {
  getAllDocs,
  getDoc,
  getSiblings,
  markdownUrl,
  sectionTitle,
  toLlmMarkdown,
  type Doc,
} from "@/lib/docs"
import { absoluteUrl, routes, site } from "@/lib/site"

// Every docs page is generated at build time; unknown slugs 404.
export const dynamicParams = false

export function generateStaticParams() {
  return getAllDocs().map(({ section, name }) => ({ section, page: name }))
}

export async function generateMetadata({
  params,
}: PageProps<"/docs/[section]/[page]">): Promise<Metadata> {
  const doc = getDoc(await params)
  if (!doc) return {}
  const title = `${doc.title} (${sectionTitle(doc.section)})`
  return {
    title,
    description: doc.description,
    alternates: { canonical: doc.href, types: { "text/markdown": `${doc.href}.md` } },
    openGraph: {
      type: "article",
      title,
      description: doc.description,
      url: doc.href,
      siteName: site.name,
    },
    twitter: { card: "summary_large_image", title, description: doc.description },
  }
}

export default async function DocPage({ params }: PageProps<"/docs/[section]/[page]">) {
  const doc = getDoc(await params)
  if (!doc) notFound()
  const { prev, next } = getSiblings(doc)
  const section = sectionTitle(doc.section)

  return (
    <div className="xl:grid xl:grid-cols-[1fr_232px]">
      <article className="mx-auto w-full max-w-3xl px-5 py-10 md:px-12 md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted">
            <ol className="flex gap-2">
              <li>
                <Link href={routes.docs} className="hover:text-ink">
                  Docs
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li>
                <Link href={sectionHref(doc)} className="text-accent hover:text-accent-strong">
                  {section}
                </Link>
              </li>
            </ol>
          </nav>
          <PageActions markdown={toLlmMarkdown(doc)} markdownUrl={markdownUrl(doc)} />
        </div>

        <h1
          className={`mt-4 text-4xl leading-tight font-semibold tracking-[-0.035em] ${/^use[A-Z]/.test(doc.title) ? "font-mono tracking-[-0.03em]" : ""}`}
        >
          {doc.title}
        </h1>

        {doc.headings.length > 2 && (
          // Below xl the right-hand table of contents is hidden; this folds it into the page.
          <details className="group mt-6 rounded-xl border border-line xl:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              On this page
              <CaretDown size={13} className="text-muted transition group-open:rotate-180" />
            </summary>
            <ul className="space-y-1 border-t border-line px-4 py-3 text-sm">
              {doc.headings.map(h => (
                <li key={h.id} className={h.depth === 3 ? "pl-4" : ""}>
                  <a href={`#${h.id}`} className="block py-0.5 text-ink-soft hover:text-accent">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="docs-prose prose mt-8 max-w-none prose-zinc">
          <Markdown source={doc.body} file={doc.file} />
        </div>

        <footer className="mt-16 border-t border-line pt-6">
          <a
            href={site.editUrl(doc.file)}
            className="inline-flex items-center gap-2 text-sm text-muted transition hover:text-ink"
          >
            <PencilSimple size={15} /> Edit this page on GitHub
          </a>
          <Pager prev={prev} next={next} />
        </footer>
      </article>

      <aside className="hidden xl:block">
        <div className="sticky top-28 max-h-[calc(100dvh-7rem)] overflow-y-auto py-14 pr-6">
          <Toc headings={doc.headings} />
        </div>
      </aside>

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "TechArticle",
              headline: doc.title,
              description: doc.description,
              url: absoluteUrl(doc.href),
              dateModified: doc.lastModified.toISOString(),
              isPartOf: { "@type": "WebSite", name: site.name, url: site.url },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Docs", item: absoluteUrl(routes.docs) },
                { "@type": "ListItem", position: 2, name: section },
                { "@type": "ListItem", position: 3, name: doc.title, item: absoluteUrl(doc.href) },
              ],
            },
          ],
        }}
      />
    </div>
  )
}

function sectionHref(doc: Doc) {
  return getAllDocs().find(d => d.section === doc.section)?.href ?? routes.docs
}

function Pager({ prev, next }: { prev?: Doc; next?: Doc }) {
  return (
    <nav aria-label="Previous and next page" className="mt-8 grid gap-3 sm:grid-cols-2">
      {prev ? (
        <Link
          href={prev.href}
          className="group rounded-xl border border-line p-4 transition hover:border-accent"
        >
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <ArrowLeft size={12} /> Previous
          </span>
          <span className="mt-1 block font-medium group-hover:text-accent">{prev.title}</span>
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link
          href={next.href}
          className="group rounded-xl border border-line p-4 text-right transition hover:border-accent"
        >
          <span className="flex items-center justify-end gap-1.5 text-xs text-muted">
            Next <ArrowRight size={12} />
          </span>
          <span className="mt-1 block font-medium group-hover:text-accent">{next.title}</span>
        </Link>
      )}
    </nav>
  )
}
