"use client"

import { useState } from "react"
import { useManageOffer, useOffers, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

export default function OffersDemo() {
  const wallet = useWallet()
  const offers = useOffers()
  const action = useManageOffer()
  const [amount, setAmount] = useState("10")
  const [price, setPrice] = useState("0.1")
  const submit = () => action.createOffer({ selling: "XLM", buying: USDC, amount, price, side: "sell" }).then(() => offers.refetch())
  const cancel = (id: string) => action.cancelOffer(id).then(() => offers.refetch())
  return (
    <DemoCard hook="useOffers + useManageOffer" description="List, create, and cancel XLM/USDC testnet offers." code={`await createOffer({ selling: "XLM", buying: USDC, amount, price })`}>
      <div style={stack}>
        {!wallet.connected && <p style={hint}>Connect a funded testnet wallet with a USDC trustline.</p>}
        <label style={label}>XLM to sell<input style={input} value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" /></label>
        <label style={label}>USDC price per XLM<input style={input} value={price} onChange={event => setPrice(event.target.value)} inputMode="decimal" /></label>
        <button style={button} disabled={!wallet.connected || action.loading} onClick={() => submit().catch(() => undefined)}>{action.loading ? "Waiting for wallet…" : "Create sell offer"}</button>
        {action.error && <p role="alert" style={failure}>{action.error.message}</p>}
        <h3 style={{ fontSize: 13 }}>Open offers</h3>
        {offers.offers.map(offer => <div key={offer.id} style={offerRow}><span>{offer.amount} at {offer.price}</span><button disabled={action.loading} onClick={() => cancel(offer.id).catch(() => undefined)}>Cancel</button></div>)}
        {!offers.loading && offers.offers.length === 0 && <p style={hint}>No open offers for this account.</p>}
      </div>
    </DemoCard>
  )
}

const stack: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 10 }
const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 5, color: "#a1a1aa", fontSize: 12 }
const input: React.CSSProperties = { padding: 9, borderRadius: 7, border: "1px solid #3f3f46", background: "#09090b", color: "white", minWidth: 0 }
const button: React.CSSProperties = { padding: 10, borderRadius: 8, border: 0, fontWeight: 700 }
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 12 }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 12 }
const offerRow: React.CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "7px 0", borderBottom: "1px solid #27272a" }
