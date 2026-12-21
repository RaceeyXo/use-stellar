import { CodePanel } from "@/components/code-panel"
import { Section, SectionHeading } from "@/components/section"
import { problem } from "@/content"

const lineCount = (src: string) => src.split("\n").length

export function Comparison() {
  return (
    <Section id="why" label="Before and after use-stellar">
      <SectionHeading title={problem.title}>{problem.body}</SectionHeading>

      <div className="reveal mt-14 grid items-start gap-4 md:grid-cols-[1.35fr_1fr]">
        <CodePanel
          code={problem.before}
          title="Balance.tsx, raw SDK"
          aside={<span className="pr-2.5">{lineCount(problem.before)} lines</span>}
        />
        <div>
          <CodePanel
            code={problem.after}
            title="Balance.tsx, use-stellar"
            aside={<span className="pr-2.5 text-accent">{lineCount(problem.after)} lines</span>}
            className="ring-4 ring-accent-wash"
          />
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Included with every hook">
            {problem.includes.map(item => (
              <li
                key={item}
                className="rounded-lg border border-line px-2.5 py-1 font-mono text-xs text-ink-soft"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  )
}
