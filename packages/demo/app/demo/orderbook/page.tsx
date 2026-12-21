"use client"

import { useOrderbook, useTrades } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

export default function OrderbookDemo() {
  const book = useOrderbook({ selling: "XLM", buying: USDC, watch: true, interval: 5000 })
  const trades = useTrades({ baseAsset: "XLM", counterAsset: USDC, limit: 5 })
  return (
    <DemoCard hook="useOrderbook + useTrades" description="Watch the XLM/USDC testnet market, its spread, and recent fills." code={`useOrderbook({ selling: "XLM", buying: USDC, watch: true })`}>
      <div style={stack}>
        <p style={hint}>Pair: XLM / USDC testnet. Get test assets from Friendbot and the issuer faucet before trading.</p>
        <div style={metrics}><span>Spread: {book.spread ?? "—"}</span><span>Mid: {book.midPrice ?? "—"}</span></div>
        {book.error && <p role="alert" style={failure}>{book.error.message}</p>}
        <MarketSide title="Bids" rows={book.bids} />
        <MarketSide title="Asks" rows={book.asks} />
        <h3 style={heading}>Recent trades</h3>
        {trades.trades.slice(0, 5).map(trade => <div key={trade.id} style={row}><span>{trade.baseAmount} XLM</span><span>{trade.price}</span></div>)}
        {(book.loading || trades.loading) && <p style={hint}>Loading market data…</p>}
      </div>
    </DemoCard>
  )
}

function MarketSide({ title, rows }: { title: string; rows: Array<{ price: string; amount: string }> }) {
  return <section><h3 style={heading}>{title}</h3>{rows.slice(0, 6).map((item, index) => <div key={`${item.price}-${item.amount}-${index}`} style={row}><span>{item.amount}</span><span>{item.price}</span></div>)}</section>
}
const stack: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 12, lineHeight: 1.5 }
const metrics: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 12, color: "#7dd3fc", fontSize: 13 }
const heading: React.CSSProperties = { fontSize: 13, margin: "8px 0 4px" }
const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 8, borderBottom: "1px solid #27272a", padding: "5px 0", fontSize: 12 }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 12 }
