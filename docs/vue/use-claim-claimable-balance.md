# useClaimClaimableBalance

Claims one balance, or up to 100 balances, for the connected account.

```ts
import { useClaimClaimableBalance } from "@use-stellar/vue"

const { claim, loading, error } = useClaimClaimableBalance()
await claim({ balanceId: balance.id })
// A list can be claimed in one transaction:
await claim({ balanceId: balances.map((balance: { id: string }) => balance.id) })
```

The balance IDs must be the 72-character hexadecimal IDs returned by `useClaimableBalance`. The method resolves `null` on failure and stores the normalized error in `error`; a failed submission or timeout is represented in `result` with its hash when available. `phase`, `loading`, and `reset()` are also provided.
