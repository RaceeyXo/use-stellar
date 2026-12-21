import { ArrowRight } from "@phosphor-icons/react/dist/ssr"
import { ButtonLink } from "@/components/button-link"
import { CopyCommand } from "@/components/copy-button"
import { hero } from "@/content"
import { routes } from "@/lib/site"

export function Closing() {
  return (
    <section
      aria-labelledby="closing-title"
      className="relative overflow-hidden border-t border-line px-5 py-24 md:py-36"
    >
      <div className="bg-blueprint pointer-events-none absolute inset-0 rotate-180" aria-hidden />
      <div className="reveal relative mx-auto max-w-3xl text-center">
        <h2
          id="closing-title"
          className="text-4xl leading-[1.05] font-semibold tracking-[-0.045em] text-balance md:text-6xl"
        >
          Build your Stellar app <span className="text-accent">today.</span>
        </h2>
        <p className="mt-5 text-lg text-ink-soft">
          Open source, Apache-2.0 licensed, and one install away.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <ButtonLink href={routes.quickstart}>
            Get started <ArrowRight size={15} weight="bold" />
          </ButtonLink>
          <CopyCommand command={hero.install} />
        </div>
      </div>
    </section>
  )
}
