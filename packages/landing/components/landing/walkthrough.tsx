import { Section, SectionHeading } from "@/components/section"
import { walkthrough } from "@/content"
import { highlightCode } from "@/lib/highlight"
import { WalkthroughTabs } from "./walkthrough-tabs"

export async function Walkthrough() {
  const steps = await Promise.all(
    walkthrough.map(async s => ({ ...s, html: await highlightCode(s.src, "tsx") }))
  )

  return (
    <Section id="code" label="Code walkthrough">
      <SectionHeading title="Ship a wallet flow in three files.">
        Wrap the app, connect a wallet, send a payment. Testnet by default, so nothing real moves
        until you say so.
      </SectionHeading>
      <div className="reveal mt-14">
        <WalkthroughTabs steps={steps} />
      </div>
    </Section>
  )
}
