import { ArrowRight } from "@phosphor-icons/react/dist/ssr"
import { ButtonLink } from "@/components/button-link"
import { CopyCommand } from "@/components/copy-button"
import { hero } from "@/content"
import { routes } from "@/lib/site"
import { HeroStack } from "./hero-stack"
import { TypedWord } from "./typed-word"

// Grid intersections (column, row on the 56px blueprint) that light up after the grid draws in.
const nodes: [number, number][] = [
  [2, 2],
  [19, 1],
  [4, 7],
  [17, 6],
  [1, 11],
  [20, 10],
  [7, 1],
  [14, 12],
  [10, 14],
  [3, 15],
  [18, 15],
]

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pb-10">
      <div className="pointer-events-none absolute inset-0 animate-grid-reveal" aria-hidden>
        <div className="bg-blueprint absolute inset-0" />
        {nodes.map(([col, row], i) => (
          <span
            key={`${col}-${row}`}
            className="absolute size-[6px] animate-node bg-accent opacity-0"
            style={{
              left: col * 56 - 3,
              top: row * 56 - 3,
              animationDelay: `${900 + i * 140}ms, ${2200 + i * 380}ms`,
            }}
          />
        ))}
      </div>

      <div className="relative flex flex-col items-center px-5 pt-16 text-center md:pt-20">
        <p className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1 font-mono text-xs text-ink-soft">
          <span className="size-1.5 bg-accent" aria-hidden />
          {hero.chip}
        </p>

        <h1
          id="hero-title"
          className="mt-6 text-[2.4rem] leading-[1.04] font-semibold tracking-[-0.045em] text-balance sm:text-5xl md:text-6xl xl:text-7xl"
        >
          {hero.title.lead} <span className="sr-only">{hero.title.words[0]}</span>
          <TypedWord words={hero.title.words} />
        </h1>

        <p className="mt-6 max-w-[44ch] text-lg leading-relaxed text-ink-soft">
          <Underlined text={hero.sub} words={hero.underline} />
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <ButtonLink href={routes.quickstart}>
            Get started <ArrowRight size={15} weight="bold" />
          </ButtonLink>
          <CopyCommand command={hero.install} />
        </div>
      </div>

      <div className="relative mt-10 px-5 md:mt-6">
        <HeroStack />
      </div>
    </section>
  )
}

/** Wraps each listed word in an underline that draws in, one after another. */
function Underlined({ text, words }: { text: string; words: string[] }) {
  const pattern = new RegExp(`\\b(${words.join("|")})\\b`)
  let n = 0
  return text.split(pattern).map((part, i) =>
    words.includes(part) ? (
      <span
        key={i}
        className="draw-underline"
        style={{ "--underline-delay": `${700 + n++ * 220}ms` } as React.CSSProperties}
      >
        {part}
      </span>
    ) : (
      part
    )
  )
}
