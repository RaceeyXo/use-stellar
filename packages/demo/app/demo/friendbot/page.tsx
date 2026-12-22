"use client"

import { useFriendbot, useWallet } from "use-stellar"
import { DemoCard } from "../../../components/DemoCard"
import { ConnectNotice, ErrorText, explorerAccount, styles } from "../../../lib/testnet"

export default function FriendbotDemo() {
  const wallet = useWallet()
  const { fund, loading, funded, error } = useFriendbot()
  const disabled = !wallet.connected || loading

  return (
    <DemoCard
      hook="useFriendbot"
      description="Fund the connected testnet account with 10,000 test XLM before its first transaction."
      code={`const { fund, loading, funded, error } = useFriendbot()\nawait fund() // the connected account`}
    >
      <div style={styles.stack}>
        <ConnectNotice reason="Connect a wallet set to Testnet. Friendbot funds that account." />
        {wallet.address && <p style={styles.hint}>Account: {wallet.address}</p>}
        <button
          type="button"
          style={styles.button}
          disabled={disabled}
          onClick={() => fund().catch(() => undefined)}
        >
          {loading ? "Funding…" : "Fund with Friendbot"}
        </button>
        {funded && wallet.address && (
          <>
            <p style={styles.success}>Funded. Balances on the other pages refresh on their own.</p>
            <a
              style={styles.link}
              target="_blank"
              rel="noreferrer"
              href={explorerAccount(wallet.address)}
            >
              View the account on Stellar Expert ↗
            </a>
          </>
        )}
        <ErrorText error={error} />
      </div>
    </DemoCard>
  )
}
