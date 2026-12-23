# useCreateClaimableBalance

Sends funds into a claimable balance for one or more recipients.

```ts
import { useCreateClaimableBalance } from "@use-stellar/vue"

const { createClaimableBalance, loading, result } = useCreateClaimableBalance()
const outcome = await createClaimableBalance({
  asset: "XLM",
  amount: "10",
  claimants: [{ destination: recipient }],
})
console.log(outcome.balanceId)
```

The `claimants` array accepts one to ten destinations and optional `unconditional`, `before`, or `after` conditions. The composable returns the created balance ID with the transaction result. Failures throw a normalized error and are also available as `error`; `phase`, `loading`, and `reset()` follow the other write composables.
