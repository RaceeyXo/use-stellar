import type { Metadata } from "next"
import { ButtonLink } from "@/components/button-link"
import { SiteHeader } from "@/components/site-header"
import { routes } from "@/lib/site"

export const metadata: Metadata = { title: "Page not found", robots: { index: false } }

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main
        id="main"
        className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-start justify-center px-5"
      >
        <p className="font-mono text-sm text-accent">404</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.035em]">
          This page does not exist.
        </h1>
        <p className="mt-4 text-lg text-ink-soft">
          It may have moved when the docs were reorganised. The introduction links to everything.
        </p>
        <div className="mt-8 flex gap-3">
          <ButtonLink href={routes.docs}>Open the docs</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            Home
          </ButtonLink>
        </div>
      </main>
    </>
  )
}
