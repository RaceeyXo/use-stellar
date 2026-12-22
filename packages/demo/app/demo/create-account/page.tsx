"use client"

import { useState } from "react"
import { isValidStellarAddress, useAccountExists, useCreateAccount, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import { ConnectNotice, ErrorText, TxLink, isAmount, styles } from "../../../lib/testnet"

export default function CreateAccountDemo() {
  const wallet = useWallet()
  const [destination, setDestination] = useState("")
  const [startingBalance, setStartingBalance] = useState("2")
  const address = destination.trim()
  const validAddress = isValidStellarAddress(address)
  const status = useAccountExists({ address: validAddress ? address : null })
  const action = useCreateAccount()
  const validBalance = isAmount(startingBalance) && Number(startingBalance) >= 1

  const disabled = !wallet.connected || action.loading || !validBalance || status.exists !== false

  const submit = () => {
    action.reset()
    action.createAccount({ destination: address, startingBalance }).catch(() => undefined)
  }

  return (
    <DemoCard
      hook="useCreateAccount"
      description="Check that an address is new with useAccountExists, then create it with a starting balance paid by your wallet."
      code={`const { exists } = useAccountExists({ address })\nconst { createAccount, phase } = useCreateAccount()\nawait createAccount({ destination: address, startingBalance: "2" })`}
    >
      <div style={styles.stack}>
        <ConnectNotice reason="Connect a funded testnet wallet. It pays the starting balance." />
        <label style={styles.label}>
          New account address
          <input
            style={styles.input}
            value={destination}
            onChange={event => setDestination(event.target.value)}
            placeholder="G…"
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        {address && (
          <p style={styles.hint}>
            {!validAddress
              ? "That is not a valid G… address."
              : status.loading
                ? "Checking the address…"
                : status.exists
                  ? "This account already exists, so it cannot be created again."
                  : status.exists === false
                    ? "This address is free to create."
                    : ""}
          </p>
        )}
        <label style={styles.label}>
          Starting balance (XLM, at least 1)
          <input
            style={styles.input}
            value={startingBalance}
            onChange={event => setStartingBalance(event.target.value)}
            inputMode="decimal"
          />
        </label>
        {!validBalance && <p style={styles.failure}>Enter an amount of at least 1 XLM.</p>}
        <button type="button" style={styles.button} disabled={disabled} onClick={submit}>
          {action.loading ? `Working: ${action.phase}…` : "Create account"}
        </button>
        <ErrorText error={action.error ?? status.error} />
        {action.result && <p style={styles.success}>Account created.</p>}
        <TxLink hash={action.result?.hash} />
      </div>
    </DemoCard>
  )
}
