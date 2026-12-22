"use client"

import { useState } from "react"
import {
  isValidAssetCode,
  isValidStellarAddress,
  useAddTrustline,
  useBalance,
  useWallet,
} from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import {
  ConnectNotice,
  ErrorText,
  TESTNET_USDC_ISSUER,
  TxLink,
  isAmount,
  styles,
} from "../../../lib/testnet"

export default function TrustlineDemo() {
  const wallet = useWallet()
  const [code, setCode] = useState("USDC")
  const [issuer, setIssuer] = useState(TESTNET_USDC_ISSUER)
  const [limit, setLimit] = useState("")
  const action = useAddTrustline()
  const validCode = isValidAssetCode(code.trim())
  const validIssuer = isValidStellarAddress(issuer.trim())
  const validLimit = limit.trim() === "" || isAmount(limit)
  const balance = useBalance({
    asset: validCode && validIssuer ? { code: code.trim(), issuer: issuer.trim() } : "XLM",
  })

  const disabled = !wallet.connected || action.loading || !validCode || !validIssuer || !validLimit

  const submit = () => {
    action.reset()
    action
      .addTrustline({
        asset: { code: code.trim(), issuer: issuer.trim() },
        limit: limit.trim() || undefined,
      })
      .catch(() => undefined)
  }

  return (
    <DemoCard
      hook="useAddTrustline"
      description="Let the connected account hold an issued asset. The default is Circle's testnet USDC."
      code={`const { addTrustline, phase } = useAddTrustline()\nawait addTrustline({ asset: { code: "USDC", issuer }, limit })`}
    >
      <div style={styles.stack}>
        <ConnectNotice reason="Connect a funded testnet wallet to sign the change-trust transaction." />
        <label style={styles.label}>
          Asset code
          <input
            style={styles.input}
            value={code}
            onChange={event => setCode(event.target.value.toUpperCase())}
          />
        </label>
        {!validCode && <p style={styles.failure}>Use 1 to 12 letters or digits.</p>}
        <label style={styles.label}>
          Issuer address
          <input
            style={styles.input}
            value={issuer}
            onChange={event => setIssuer(event.target.value)}
            spellCheck={false}
          />
        </label>
        {!validIssuer && <p style={styles.failure}>That is not a valid G… address.</p>}
        <label style={styles.label}>
          Limit (optional, empty means the maximum)
          <input
            style={styles.input}
            value={limit}
            onChange={event => setLimit(event.target.value)}
            inputMode="decimal"
          />
        </label>
        {!validLimit && (
          <p style={styles.failure}>Enter a positive amount with up to 7 decimals.</p>
        )}
        <button type="button" style={styles.button} disabled={disabled} onClick={submit}>
          {action.loading ? `Working: ${action.phase}…` : "Add trustline"}
        </button>
        <ErrorText error={action.error} />
        {action.result && (
          <p style={styles.success}>
            Trustline added. Get test USDC at faucet.circle.com (Stellar testnet).
          </p>
        )}
        <TxLink hash={action.result?.hash} />
        {wallet.connected && validCode && validIssuer && !balance.loading && !balance.error && (
          <p style={styles.hint}>
            {balance.balance === null
              ? "This account has no trustline for the asset yet."
              : `Trustline in place. Balance: ${balance.balance} ${code}`}
          </p>
        )}
      </div>
    </DemoCard>
  )
}
