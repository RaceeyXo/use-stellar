"use client"

import { useState } from "react"
import { usePathPayment, usePaymentPaths, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import {
  ConnectNotice,
  ErrorText,
  TESTNET_USDC,
  TxLink,
  isAmount,
  styles,
} from "../../../lib/testnet"
import { minimumReceived, percentToBasisPoints } from "../../../lib/slippage"

export default function SwapDemo() {
  const wallet = useWallet()
  const [amount, setAmount] = useState("10")
  const [slippage, setSlippage] = useState("1")
  const validAmount = isAmount(amount)

  const quote = usePaymentPaths({
    mode: "strictSend",
    sourceAsset: "XLM",
    sourceAmount: validAmount ? amount.trim() : "1",
    destinationAsset: TESTNET_USDC,
    destinationAddress: wallet.address ?? undefined,
    enabled: validAmount,
    watch: true,
  })
  const best = validAmount ? quote.paths[0] : undefined
  const basisPoints = percentToBasisPoints(slippage)
  const minimum =
    best && basisPoints !== null ? minimumReceived(best.destinationAmount, basisPoints) : null
  const action = usePathPayment()

  // No limit, no swap: the button stays disabled and submit() bails out.
  const disabled = !wallet.connected || !best || !minimum || action.loading

  const submit = () => {
    if (!wallet.address || !best || !minimum) return
    action.reset()
    action
      .pathPayment({
        mode: "strictSend",
        destination: wallet.address,
        sendAsset: "XLM",
        sendAmount: amount.trim(),
        destAsset: TESTNET_USDC,
        destMin: minimum,
        path: best.path,
      })
      .catch(() => undefined)
  }

  return (
    <DemoCard
      hook="usePaymentPaths + usePathPayment"
      description="Quote an XLM → USDC swap, set a slippage limit, see the least you will receive, then swap atomically."
      code={`const { paths } = usePaymentPaths({ mode: "strictSend", sourceAsset: "XLM", sourceAmount, destinationAsset: USDC })\nawait pathPayment({ mode: "strictSend", destination: me, sendAsset: "XLM", sendAmount, destAsset: USDC, destMin, path: paths[0].path })`}
    >
      <div style={styles.stack}>
        <ConnectNotice reason="Connect a funded testnet wallet with a USDC trustline to swap." />
        <p style={styles.hint}>
          Fund XLM on the Friendbot page and add a USDC trustline on the trustline page. Quotes come
          from testnet offers and pools, which are often empty: place a USDC → XLM offer from a
          second account on the offers page to make a market.
        </p>
        <label style={styles.label}>
          XLM to send
          <input
            style={styles.input}
            value={amount}
            onChange={e => setAmount(e.target.value)}
            inputMode="decimal"
          />
        </label>
        {!validAmount && (
          <p style={styles.failure}>Enter a positive amount with up to 7 decimals.</p>
        )}
        <label style={styles.label}>
          Slippage limit (%)
          <input
            style={styles.input}
            value={slippage}
            onChange={e => setSlippage(e.target.value)}
            inputMode="decimal"
          />
        </label>
        {basisPoints === null && <p style={styles.failure}>Enter a percentage from 0 to 99.99.</p>}
        <div style={{ ...styles.notice, gap: 4 }}>
          <span>
            Best quote:{" "}
            {best
              ? `${best.destinationAmount} USDC`
              : quote.loading
                ? "Searching…"
                : "No route found"}
          </span>
          <span>You receive at least: {minimum ? `${minimum} USDC` : "—"}</span>
          {quote.lastUpdated && (
            <span style={{ color: "#71717a" }}>
              Quoted {quote.lastUpdated.toLocaleTimeString()}
            </span>
          )}
        </div>
        <ErrorText error={quote.error} />
        <button type="button" style={styles.button} disabled={disabled} onClick={submit}>
          {action.loading ? `Working: ${action.phase}…` : "Swap with this limit"}
        </button>
        <ErrorText error={action.error} />
        {action.result && <p style={styles.success}>Swapped.</p>}
        <TxLink hash={action.result?.hash} />
      </div>
    </DemoCard>
  )
}
