"use client"

import { useState } from "react"
import type { CSSProperties, ReactNode } from "react"
import Link from "next/link"
import { shortenAddress, useSorobanWrite, useTransaction, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"

const DEFAULT_CONTRACT_ID = process.env.NEXT_PUBLIC_INCREMENT_CONTRACT_ID ?? ""

export default function SorobanWriteDemo() {
  const wallet = useWallet()
  const [contractId, setContractId] = useState(DEFAULT_CONTRACT_ID)
  const { invoke, loading, error, result, phase, reset } = useSorobanWrite<number>()
  const timedOutHash = error?.code === "TX_TIMEOUT" ? (error.hash ?? null) : null
  const followUp = useTransaction({ hash: timedOutHash, watch: true })
  const id = contractId.trim()
  const disabled = !wallet.connected || loading || !id

  async function handleIncrement() {
    try {
      await invoke({ contractId: id, method: "increment" })
    } catch {
      // The hook already stores the error in `error`.
    }
  }

  return (
    <DemoCard
      hook="useSorobanWrite"
      description="Call a Soroban contract method that changes state. The wallet signs, the hook submits, then polls until the call lands and decodes the return value."
      code={`const { invoke, result, error, phase } = useSorobanWrite<number>()

await invoke({ contractId, method: "increment" })
// result = { hash: "…", result: 3 }`}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {!wallet.connected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text color="#facc15">Connect Freighter on testnet to call the contract.</Text>
            <button
              onClick={() => wallet.connect("freighter")}
              disabled={wallet.connecting}
              style={buttonStyle(wallet.connecting)}
            >
              {wallet.connecting ? "Connecting..." : "Connect wallet"}
            </button>
          </div>
        )}

        <Field label="Increment contract ID (testnet)">
          <input
            value={contractId}
            onChange={event => setContractId(event.target.value)}
            placeholder="C..."
            style={inputStyle}
          />
        </Field>

        <button onClick={handleIncrement} disabled={disabled} style={buttonStyle(disabled)}>
          {phaseLabel(phase)}
        </button>

        {result && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Row label="New value" value={String(result.result)} />
            <Row label="Hash" value={shortenAddress(result.hash)} />
          </div>
        )}

        {error && error.code === "WALLET_REQUEST_REJECTED" && (
          <Text color="#facc15">You rejected the signature. Nothing was submitted.</Text>
        )}

        {error && error.code === "TX_TIMEOUT" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text color="#facc15">
              The call was submitted, but it did not confirm in time. It may still succeed.
              Following the hash with useTransaction:
            </Text>
            {timedOutHash && <Row label="Hash" value={shortenAddress(timedOutHash)} />}
            <Row
              label="Status"
              value={
                followUp.transaction?.status ?? (followUp.loading ? "checking..." : "not found yet")
              }
            />
            {followUp.error && <Text color="#f87171">{followUp.error.message}</Text>}
          </div>
        )}

        {error && error.code !== "WALLET_REQUEST_REJECTED" && error.code !== "TX_TIMEOUT" && (
          <Text color="#f87171">{`${error.code}: ${error.message}`}</Text>
        )}

        {(result || error) && (
          <button onClick={reset} style={secondaryButtonStyle}>
            Reset
          </button>
        )}

        <Text color="#666">
          Each call emits an event. Open the events demo in another tab to watch it arrive.
        </Text>
        <Link href="/demo/events" style={{ color: "#7dd3fc", fontSize: 13 }}>
          Open the useContractEvents demo →
        </Link>

        <DeployHelp />
      </div>
    </DemoCard>
  )
}

function phaseLabel(phase: string): string {
  if (phase === "building") return "Simulating..."
  if (phase === "signing") return "Check your wallet..."
  if (phase === "submitting") return "Submitting..."
  if (phase === "confirming") return "Confirming..."
  return "Increment"
}

function DeployHelp() {
  return (
    <details style={{ color: "#888", fontSize: 13 }}>
      <summary style={{ cursor: "pointer" }}>No contract, or the testnet was reset?</summary>
      <p style={{ margin: "8px 0" }}>
        Testnet is wiped from time to time, and every contract on it goes with it. Deploy the
        increment example from soroban-examples/events again with the Stellar CLI:
      </p>
      <pre style={preStyle}>
        {`git clone https://github.com/stellar/soroban-examples
cd soroban-examples/events
stellar contract build
stellar keys generate demo --network testnet --fund
stellar contract deploy \\
  --wasm target/wasm32v1-none/release/soroban_events_contract.wasm \\
  --source demo --network testnet`}
      </pre>
      <p style={{ margin: "8px 0" }}>
        Paste the printed contract ID above, or set it for every page in packages/demo/.env.local:
      </p>
      <pre style={preStyle}>NEXT_PUBLIC_INCREMENT_CONTRACT_ID=C...</pre>
    </details>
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
      <span style={{ color: "#e0e0e0", fontSize: 13, fontFamily: "monospace" }}>{value}</span>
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

const preStyle: CSSProperties = {
  margin: 0,
  background: "#111",
  borderRadius: 6,
  padding: "8px 10px",
  color: "#e0e0e0",
  fontSize: 12,
  fontFamily: "monospace",
  whiteSpace: "pre-wrap",
  wordBreak: "break-all",
}

const secondaryButtonStyle: CSSProperties = {
  padding: "8px 16px",
  borderRadius: 8,
  border: "1px solid #333",
  background: "transparent",
  color: "#aaa",
  cursor: "pointer",
  fontSize: 13,
}

function buttonStyle(disabled: boolean): CSSProperties {
  return {
    padding: "10px 20px",
    borderRadius: 8,
    border: "none",
    cursor: disabled ? "default" : "pointer",
    fontWeight: 500,
    fontSize: 14,
    opacity: disabled ? 0.5 : 1,
    background: "#7dd3fc",
    color: "#0f0f0f",
  }
}
