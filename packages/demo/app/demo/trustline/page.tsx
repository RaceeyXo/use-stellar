"use client"

import { useState } from "react"
import { useAddTrustline, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const TESTNET_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"

export default function TrustlineDemo() {
  const wallet = useWallet()
  const [code, setCode] = useState("USDC")
  const [issuer, setIssuer] = useState(TESTNET_USDC_ISSUER)
  const [limit, setLimit] = useState("")
  const action = useAddTrustline()
  const disabled = !wallet.connected || action.loading || !code || !issuer
  const submit = () => action.addTrustline({ asset: { code: code.trim(), issuer: issuer.trim() }, limit: limit || undefined }).catch(() => undefined)
  return (
    <DemoCard hook="useAddTrustline" description="Authorize the connected testnet account to hold an issued asset." code={`await addTrustline({ asset: { code: "USDC", issuer }, limit })`}>
      <div style={stack}>
        {!wallet.connected && <p style={hint}>Connect a testnet wallet to sign a change-trust transaction.</p>}
        <label style={label}>Asset code<input style={input} value={code} onChange={event => setCode(event.target.value.toUpperCase())} /></label>
        <label style={label}>Issuer address<input style={input} value={issuer} onChange={event => setIssuer(event.target.value)} /></label>
        <label style={label}>Limit (optional)<input style={input} value={limit} onChange={event => setLimit(event.target.value)} inputMode="decimal" /></label>
        <button style={button} disabled={disabled} onClick={submit}>{action.loading ? `Transaction: ${action.phase}` : "Add trustline"}</button>
        {action.error && <p role="alert" style={failure}>{action.error.message}</p>}
        {action.result?.hash && <a style={link} target="_blank" rel="noreferrer" href={`https://stellar.expert/explorer/testnet/tx/${action.result.hash}`}>View transaction on Stellar Expert ↗</a>}
      </div>
    </DemoCard>
  )
}

const stack: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 12 }
const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, color: "#a1a1aa", fontSize: 12 }
const input: React.CSSProperties = { padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#09090b", color: "white", minWidth: 0 }
const button: React.CSSProperties = { padding: 10, borderRadius: 8, border: 0, fontWeight: 700 }
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 13 }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 13 }
const link: React.CSSProperties = { color: "#7dd3fc", fontSize: 13 }
