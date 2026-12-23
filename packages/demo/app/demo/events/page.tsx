"use client"

import { useState } from "react"
import type { CSSProperties, ReactNode } from "react"
import Link from "next/link"
import { useContractEvents } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const DEFAULT_CONTRACT_ID = process.env.NEXT_PUBLIC_INCREMENT_CONTRACT_ID ?? ""

export default function ContractEventsDemo() {
  const [contractId, setContractId] = useState(DEFAULT_CONTRACT_ID)
  const id = contractId.trim()
  const { events, latestLedger, loading, error, clear } = useContractEvents({
    contractIds: id ? [id] : [],
    enabled: id.length > 0,
  })
  const newestFirst = [...events].reverse()

  return (
    <DemoCard
      hook="useContractEvents"
      description="Watch the events a Soroban contract emits. The hook polls the RPC from the latest ledger, so only events from now on appear, newest at the top."
      code={`const { events, latestLedger, clear } = useContractEvents({
  contractIds: [contractId],
})`}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Contract ID (testnet)">
          <input
            value={contractId}
            onChange={event => setContractId(event.target.value)}
            placeholder="C..."
            style={inputStyle}
          />
        </Field>

        {!id && <Text color="#facc15">Enter a contract ID to start watching.</Text>}

        {id && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#666", fontSize: 13 }}>
              {latestLedger === null ? "Connecting..." : `Watching from ledger ${latestLedger}`}
              {loading ? " · polling" : ""}
            </span>
            <button
              onClick={clear}
              disabled={events.length === 0}
              style={secondaryButtonStyle(events.length === 0)}
            >
              Clear
            </button>
          </div>
        )}

        {error && <Text color="#f87171">{`${error.code}: ${error.message}`}</Text>}

        {id && events.length === 0 && !error && (
          <Text color="#666">No events yet. Call increment from the write demo to emit one.</Text>
        )}

        {newestFirst.map(event => (
          <div
            key={event.id}
            style={{
              background: "#111",
              border: "1px solid #2a2a2a",
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <Row label="Ledger" value={String(event.ledger)} />
            <Row label="Topics" value={JSON.stringify(event.topics)} />
            <Row label="Value" value={JSON.stringify(event.value)} />
            <Row label="Closed at" value={event.ledgerClosedAt} />
          </div>
        ))}

        <Link href="/demo/soroban-write" style={{ color: "#7dd3fc", fontSize: 13 }}>
          Open the useSorobanWrite demo →
        </Link>
      </div>
    </DemoCard>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ color: "#666", fontSize: 13 }}>{label}</span>
      {children}
    </label>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
      <span style={{ color: "#666", fontSize: 13 }}>{label}</span>
      <span
        style={{
          color: "#e0e0e0",
          fontSize: 13,
          fontFamily: "monospace",
          textAlign: "right",
          wordBreak: "break-all",
        }}
      >
        {value}
      </span>
    </div>
  )
}

function Text({ children, color = "#e0e0e0" }: { children: string; color?: string }) {
  return <p style={{ margin: 0, color, fontSize: 13 }}>{children}</p>
}

const inputStyle: CSSProperties = {
  background: "#111",
  border: "1px solid #333",
  borderRadius: 6,
  color: "#e0e0e0",
  padding: "8px 10px",
  fontSize: 13,
  fontFamily: "monospace",
  width: "100%",
  boxSizing: "border-box",
}

function secondaryButtonStyle(disabled: boolean): CSSProperties {
  return {
    padding: "6px 14px",
    borderRadius: 8,
    border: "1px solid #333",
    background: "transparent",
    color: "#aaa",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    fontSize: 13,
  }
}
