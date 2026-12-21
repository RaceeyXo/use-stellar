"use client"

import { useFriendbot, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

export default function FriendbotDemo() {
  const wallet = useWallet()
  const { fund, loading, funded, error } = useFriendbot()
  const disabled = !wallet.connected || loading
  return (
    <DemoCard hook="useFriendbot" description="Fund the connected testnet account before making its first transaction." code={`const { fund } = useFriendbot()\nawait fund()`}>
      <div style={stack}>
        <p style={hint}>{wallet.connected ? `Ready to fund ${wallet.address}` : "Connect a testnet wallet to enable Friendbot."}</p>
        {!wallet.connected && <button style={button} onClick={() => wallet.connect("freighter")}>Connect Freighter</button>}
        <button style={button} disabled={disabled} onClick={() => fund().catch(() => undefined)}>{loading ? "Funding…" : "Fund connected account"}</button>
        {funded && <p style={success}>Account funded successfully. Your balance query will refresh automatically.</p>}
        {error && <p role="alert" style={failure}>{error.message}</p>}
      </div>
    </DemoCard>
  )
}

const stack: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 12 }
const hint: React.CSSProperties = { color: "#a1a1aa", fontSize: 13, overflowWrap: "anywhere" }
const button: React.CSSProperties = { padding: "10px 12px", borderRadius: 8, border: 0, fontWeight: 700, cursor: "pointer" }
const success: React.CSSProperties = { color: "#4ade80", fontSize: 13 }
const failure: React.CSSProperties = { color: "#f87171", fontSize: 13 }
