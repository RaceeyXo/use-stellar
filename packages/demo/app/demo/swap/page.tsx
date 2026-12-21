"use client"

import { useMemo, useState } from "react"
import { usePathPayment, usePaymentPaths, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

function applySlippage(amount: string, basisPoints: string): string | null {
  if (!/^\d+(?:\.\d{1,7})?$/.test(amount) || !/^\d+$/.test(basisPoints)) return null
  const bps = BigInt(basisPoints)
  if (bps < 0n || bps >= 10_000n) return null
  const [whole, fraction = ""] = amount.split(".")
  const stroops = BigInt(whole) * 10_000_000n + BigInt((fraction + "0000000").slice(0, 7))
  const minimum = stroops * (10_000n - bps) / 10_000n
  return `${minimum / 10_000_000n}.${(minimum % 10_000_000n).toString().padStart(7, "0")}`.replace(/\.?0+$/, "")
}

export default function SwapDemo() {
  const wallet = useWallet()
  const [amount, setAmount] = useState("10")
  const [slippage, setSlippage] = useState("100")
  const quote = usePaymentPaths({ mode: "strictSend", sourceAsset: "XLM", sourceAmount: amount || "0", destinationAsset: USDC, destinationAddress: wallet.address || undefined, enabled: Boolean(amount), watch: true })
  const selected = quote.paths[0]
  const minimum = useMemo(() => selected ? applySlippage(selected.destinationAmount, slippage) : null, [selected, slippage])
  const action = usePathPayment()
  const submit = () => {
    if (!wallet.address || !selected || !minimum) return
    return action.pathPayment({ mode: "strictSend", destination: wallet.address, sendAsset: "XLM", sendAmount: amount, destAsset: USDC, destMin: minimum, path: selected.path })
  }
  return (
    <DemoCard hook="usePaymentPaths + usePathPayment" description="Quote and submit an atomic XLM-to-USDC testnet swap with an explicit slippage floor." code={`const quote = usePaymentPaths({ mode: "strictSend", sourceAsset: "XLM", sourceAmount, destinationAsset: USDC })\nawait pathPayment({ ...quote, destMin })`}>
      <div style={stack}>
        <p style={hint}>The connected account needs XLM and a USDC trustline. Quotes come from testnet order books and liquidity pools.</p>
        <label style={label}>XLM to send<input style={input} value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" /></label>
        <label style={label}>Slippage limit (basis points)<input style={input} value={slippage} onChange={event => setSlippage(event.target.value)} inputMode="numeric" /></label>
        <div style={quoteBox}><span>Best quote: {selected?.destinationAmount ?? "—"} USDC</span><span>Minimum received: {minimum ?? "Set a valid limit"} USDC</span></div>
        <button style={button} disabled={!wallet.connected || !selected || !minimum || action.loading} onClick={() => submit()?.catch(() => undefined)}>{action.loading ? `Swap: ${action.phase}` : "Swap with this limit"}</button>
        {action.error && <p role="alert" style={failure}>{action.error.message}</p>}
        {action.result?.hash && <a style={link} target="_blank" rel="noreferrer" href={`https://stellar.expert/explorer/testnet/tx/${action.result.hash}`}>View swap transaction ↗</a>}
      </div>
    </DemoCard>
  )
}

const stack: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 10 }
const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 5, color: "#a1a1aa", fontSize: 12 }
const input: React.CSSProperties = { padding: 9, borderRadius: 7, border: "1px solid #3f3f46", background: "#09090b", color: "white", minWidth: 0 }
const quoteBox: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 5, padding: 10, borderRadius: 8, background: "#27272a", fontSize: 12 }
const button: React.CSSProperties = { padding: 10, borderRadius: 8, border: 0, fontWeight: 700 }
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 12, lineHeight: 1.5 }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 12 }
const link: React.CSSProperties = { color: "#7dd3fc", fontSize: 13 }
