# useAccountMerge

Closes the connected account and sends its remaining XLM to an existing destination. This cannot be undone, so ask for confirmation before calling it.

```ts
import { useAccountMerge } from "@use-stellar/vue"

const { merge, closedAccount, loading, error } = useAccountMerge()
await merge({ destination: recipient })
if (closedAccount.value) {
  // Tell the user the wallet's account was closed, then offer to disconnect.
}
```

The composable checks the account's trustlines, offers, data entries, extra signers, and sponsorship blockers through the core action. Failures throw a normalized error and remain available as `error`; `result`, `phase`, `loading`, and `reset()` expose the transaction state. After success, `closedAccount` contains the closed address while the wallet remains connected.
