"use client"

import { useState } from "react"
import { useOrderbook, useTrades } from "use-stellar"
import type { Asset } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import {
  ErrorText,
  TESTNET_USDC_ISSUER,
  assetLabel,
  parseAsset,
  styles,
} from "../../../lib/testnet"

const PRESETS: Array<{ label: string; selling: string; buying: string }> = [
  { label: "XLM / USDC", selling: "XLM", buying: `USDC:${TESTNET_USDC_ISSUER}` },
  { label: "USDC / XLM", selling: `USDC:${TESTNET_USDC_ISSUER}`, buying: "XLM" },
]

export default function OrderbookDemo() {
  const [sellingText, setSellingText] = useState(PRESETS[0].selling)
  const [buyingText, setBuyingText] = useState(PRESETS[0].buying)
  const selling = parseAsset(sellingText)
  const buying = parseAsset(buyingText)
  const valid = Boolean(selling && buying) && sellingText.trim() !== buyingText.trim()
  // Hooks need assets even when the form is invalid; `enabled` keeps them idle then.
  const pair: [Asset, Asset] = valid ? [selling as Asset, buying as Asset] : ["XLM", "XLM"]

  const book = useOrderbook({
    selling: pair[0],
    buying: pair[1],
    limit: 10,
    watch: true,
    enabled: valid,
  })
  // An empty address means the whole market, not just the connected account's trades.
  const trades = useTrades({
    address: "",
    baseAsset: valid ? pair[0] : null,
    counterAsset: valid ? pair[1] : null,
    limit: 5,
  })
  const counter = assetLabel(pair[1])

  return (
    <DemoCard
      hook="useOrderbook + useTrades"
      description="Bids, asks, spread and recent trades for any testnet pair. The book refreshes every 5 seconds while the tab is visible."
      code={`const book = useOrderbook({ selling, buying, watch: true })\nconst { trades } = useTrades({ address: "", baseAsset: selling, counterAsset: buying })`}
    >
      <div style={styles.stack}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {PRESETS.map(preset => (
            <button
              key={preset.label}
              type="button"
              style={styles.button}
              onClick={() => {
                setSellingText(preset.selling)
                setBuyingText(preset.buying)
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <label style={styles.label}>
          Base asset (XLM or CODE:ISSUER)
          <input
            style={styles.input}
            value={sellingText}
            onChange={e => setSellingText(e.target.value)}
            spellCheck={false}
          />
        </label>
        <label style={styles.label}>
          Counter asset (XLM or CODE:ISSUER)
          <input
            style={styles.input}
            value={buyingText}
            onChange={e => setBuyingText(e.target.value)}
            spellCheck={false}
          />
        </label>
        {!valid && (
          <p style={styles.failure}>Enter two different assets, each XLM or CODE:ISSUER.</p>
        )}
        <p style={styles.hint}>
          Testnet markets are thin. Place an offer on the offers page to see it appear here.
        </p>
        {valid && (
          <>
            <div
              style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "#7dd3fc", fontSize: 13 }}
            >
              <span>Spread: {book.spread ?? "—"}</span>
              <span>Mid price: {book.midPrice ?? "—"}</span>
            </div>
            <ErrorText error={book.error} />
            <Side title={`Bids (price in ${counter})`} rows={book.bids} />
            <Side title={`Asks (price in ${counter})`} rows={book.asks} />
            <h3 style={{ fontSize: 13, margin: "8px 0 0" }}>Recent trades</h3>
            {trades.trades.map(trade => (
              <div key={trade.id} style={styles.row}>
                <span>
                  {trade.baseAmount} {assetLabel(pair[0])}
                </span>
                <span>
                  at {trade.price} {counter}
                </span>
              </div>
            ))}
            {!trades.loading && trades.trades.length === 0 && (
              <p style={styles.hint}>No trades yet.</p>
            )}
            <ErrorText error={trades.error} />
            {book.loading && <p style={styles.hint}>Loading the order book…</p>}
          </>
        )}
      </div>
    </DemoCard>
  )
}

function Side({ title, rows }: { title: string; rows: Array<{ price: string; amount: string }> }) {
  return (
    <section>
      <h3 style={{ fontSize: 13, margin: "8px 0 4px" }}>{title}</h3>
      <div style={{ ...styles.row, color: "#71717a" }}>
        <span>Amount</span>
        <span>Price</span>
      </div>
      {rows.length === 0 && <p style={styles.hint}>Empty.</p>}
      {rows.map((item, index) => (
        <div key={`${item.price}-${index}`} style={styles.row}>
          <span>{item.amount}</span>
          <span>{item.price}</span>
        </div>
      ))}
    </section>
  )
}
