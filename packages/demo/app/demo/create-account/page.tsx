"use client"

import { useState } from "react"
import { useAccountExists, useCreateAccount, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

export default function CreateAccountDemo() {
  const wallet = useWallet()
  const [destination, setDestination] = useState("")
  const [startingBalance, setStartingBalance] = useState("2")
  const status = useAccountExists({ address: destination || undefined })
  const action = useCreateAccount()
  const disabled = !wallet.connected || action.loading || !destination || status.exists === true
  const submit = () => action.createAccount({ destination: destination.trim(), startingBalance }).catch(() => undefined)
  return (
    <DemoCard hook="useCreateAccount + useAccountExists" description="Validate and create a funded Stellar testnet account." code={`const exists = useAccountExists({ address })\nawait createAccount({ destination: address, startingBalance: "2" })`}>
      <div style={stack}>
        {!wallet.connected && <p style={hint}>Connect a testnet wallet; it will pay the starting balance.</p>}
        <label style={label}>Destination account<input aria-label="Destination account" style={input} value={destination} onChange={event => setDestination(event.target.value)} placeholder="G…" /></label>
        <label style={label}>Starting balance (XLM)<input aria-label="Starting balance" style={input} value={startingBalance} onChange={event => setStartingBalance(event.target.value)} inputMode="decimal" /></label>
        {destination && <p style={hint}>{status.loading ? "Checking account…" : status.exists ? "This account already exists." : status.reason === "invalid_format" ? "Enter a valid G address." : "Address is available to create."}</p>}
        <button style={button} disabled={disabled} onClick={submit}>{action.loading ? "Waiting for wallet…" : "Create account"}</button>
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
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 13, overflowWrap: "anywhere" }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 13 }
const link: React.CSSProperties = { color: "#7dd3fc", fontSize: 13 }
