# useFeeBump

Wraps an already signed transaction in a fee-bump transaction paid for by the connected wallet.

```ts
import { useFeeBump } from "@use-stellar/vue"

const { feeBump, loading, result, error } = useFeeBump()
const outcome = await feeBump({ innerXdr: signedEnvelope, fee: "1000" })
console.log(outcome.hash, outcome.innerHash)
```

`innerXdr` is the signed envelope in base64. `fee` or `feeMultiplier` chooses the new fee rate. The returned `hash` is the outer transaction hash and `innerHash` is the wrapped transaction hash. Failures are thrown and also exposed through `error`; a timeout leaves a pending result so it can be polled before retrying.
