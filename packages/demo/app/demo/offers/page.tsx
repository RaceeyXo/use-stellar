"use client"

import { useState } from "react"
import { useManageOffer, useOffers, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import {
  ConnectNotice,
  ErrorText,
  TESTNET_USDC,
  TxLink,
  assetLabel,
  isAmount,
  styles,
} from "../../../lib/testnet"

type Side = "sell" | "buy"

export default function OffersDemo() {
  const wallet = useWallet()
  const offers = useOffers({ limit: 20 })
  const action = useManageOffer()
  const [side, setSide] = useState<Side>("sell")
  const [amount, setAmount] = useState("10")
  const [price, setPrice] = useState("0.1")
  const [cancelling, setCancelling] = useState<string | null>(null)

  const valid = isAmount(amount) && isAmount(price)
  const disabled = !wallet.connected || action.loading || !valid

  // Sell: amount of XLM, price in USDC per XLM. Buy: amount of XLM wanted, same price unit.
  const create = () => {
    action.reset()
    const params =
      side === "sell"
        ? { selling: "XLM" as const, buying: TESTNET_USDC, amount, price, side }
        : { selling: TESTNET_USDC, buying: "XLM" as const, amount, price, side }
    // Offer lists refresh themselves after a successful write.
    action.createOffer(params).catch(() => undefined)
  }

  const cancel = (id: string) => {
    if (!window.confirm(`Cancel offer ${id}?`)) return
    action.reset()
    setCancelling(id)
    action
      .cancelOffer(id)
      .catch(() => undefined)
      .finally(() => setCancelling(null))
  }

  return (
    <DemoCard
      hook="useOffers + useManageOffer"
      description="List the connected account's open offers, place an XLM/USDC offer, and cancel one."
      code={`const { offers } = useOffers()\nconst { createOffer, cancelOffer } = useManageOffer()\nawait createOffer({ selling: "XLM", buying: USDC, amount: "10", price: "0.1" })`}
    >
      <div style={styles.stack}>
        <ConnectNotice reason="Connect a funded testnet wallet with a USDC trustline (see the trustline page)." />
        <label style={styles.label}>
          Side
          <select style={styles.input} value={side} onChange={e => setSide(e.target.value as Side)}>
            <option value="sell">Sell XLM for USDC</option>
            <option value="buy">Buy XLM with USDC</option>
          </select>
        </label>
        <label style={styles.label}>
          XLM amount
          <input
            style={styles.input}
            value={amount}
            onChange={e => setAmount(e.target.value)}
            inputMode="decimal"
          />
        </label>
        <label style={styles.label}>
          Price (USDC per XLM)
          <input
            style={styles.input}
            value={price}
            onChange={e => setPrice(e.target.value)}
            inputMode="decimal"
          />
        </label>
        {!valid && (
          <p style={styles.failure}>Amount and price must be positive, with up to 7 decimals.</p>
        )}
        <button type="button" style={styles.button} disabled={disabled} onClick={create}>
          {action.loading && !cancelling
            ? `Working: ${action.phase}…`
            : side === "sell"
              ? "Place sell offer"
              : "Place buy offer"}
        </button>
        <ErrorText error={action.error} />
        <TxLink hash={action.result?.hash} />

        <h3 style={{ fontSize: 13, margin: "8px 0 0" }}>Your open offers</h3>
        {offers.loading && <p style={styles.hint}>Loading offers…</p>}
        <ErrorText error={offers.error} />
        {offers.offers.map(offer => (
          <div key={offer.id} style={{ ...styles.row, flexWrap: "wrap", alignItems: "center" }}>
            <span>
              Sell {offer.amount} {assetLabel(offer.selling)} at {offer.price}{" "}
              {assetLabel(offer.buying)}
            </span>
            <button
              type="button"
              aria-label={`Cancel offer ${offer.id}`}
              disabled={action.loading}
              onClick={() => cancel(offer.id)}
            >
              {cancelling === offer.id ? "Cancelling…" : "Cancel"}
            </button>
          </div>
        ))}
        {wallet.connected && !offers.loading && offers.offers.length === 0 && (
          <p style={styles.hint}>No open offers for this account.</p>
        )}
        {(offers.hasPrev || offers.hasNext) && (
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={!offers.hasPrev} onClick={() => offers.fetchPrev()}>
              Previous
            </button>
            <button type="button" disabled={!offers.hasNext} onClick={() => offers.fetchNext()}>
              Next
            </button>
          </div>
        )}
      </div>
    </DemoCard>
  )
}
