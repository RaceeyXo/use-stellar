import { wallets } from "@/content"

/** Supported wallets drifting past. The only marquee on the page; it stops under reduced motion. */
export function WalletMarquee() {
  return (
    <section aria-labelledby="wallets-title" className="border-t border-line py-10">
      <h2 id="wallets-title" className="px-5 text-sm text-muted md:px-12">
        One <code className="font-mono text-ink">useWallet()</code> for every major Stellar wallet
      </h2>
      <div className="mt-6 overflow-hidden mask-x-from-90% mask-x-to-100%">
        <div className="flex w-max animate-marquee">
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 gap-16 pr-16">
              {wallets.map((w) => (
                <li key={w} className="text-2xl font-semibold tracking-tight text-ink/70">
                  {w}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  )
}
