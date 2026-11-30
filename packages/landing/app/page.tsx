import { JsonLd } from "@/components/json-ld"
import { Closing } from "@/components/landing/closing"
import { Comparison } from "@/components/landing/comparison"
import { Faq } from "@/components/landing/faq"
import { Features } from "@/components/landing/features"
import { Frameworks } from "@/components/landing/frameworks"
import { Hero } from "@/components/landing/hero"
import { HookIndex } from "@/components/landing/hook-index"
import { Stats } from "@/components/landing/stats"
import { Walkthrough } from "@/components/landing/walkthrough"
import { WalletMarquee } from "@/components/landing/wallet-marquee"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { faq } from "@/content"
import { getNav } from "@/lib/docs"
import { site } from "@/lib/site"

export default function HomePage() {
  const hooks = getNav().find((s) => s.id === "hooks")?.pages ?? []

  return (
    <>
      <SiteHeader />
      {/* The page frame: content sits between two hairline rails. */}
      <main id="main" className="mx-auto max-w-[1200px] border-x border-line">
        <Hero />
        <WalletMarquee />
        <Comparison />
        <Features />
        <Walkthrough />
        <Stats hookCount={hooks.length} />
        <Frameworks />
        <HookIndex hooks={hooks} />
        <Faq />
        <Closing />
      </main>
      <SiteFooter />

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", name: site.name, url: site.url, description: site.description },
            {
              "@type": "SoftwareSourceCode",
              name: site.name,
              description: site.description,
              url: site.url,
              codeRepository: site.repo,
              programmingLanguage: ["TypeScript", "JavaScript"],
              runtimePlatform: ["React", "Vue", "React Native"],
              license: "https://www.apache.org/licenses/LICENSE-2.0",
              version: site.version,
            },
            {
              "@type": "FAQPage",
              mainEntity: faq.map((item) => ({
                "@type": "Question",
                name: item.q,
                acceptedAnswer: { "@type": "Answer", text: item.a },
              })),
            },
          ],
        }}
      />
    </>
  )
}
