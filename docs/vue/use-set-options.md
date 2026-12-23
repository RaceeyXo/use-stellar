# useSetOptions

Changes the connected account's signers, thresholds, master-key weight, or home domain.

```ts
import { useSetOptions } from "@use-stellar/vue"

const { setOptions, loading, error, result, reset } = useSetOptions()
await setOptions({ homeDomain: "example.com" })
```

`setOptions` accepts the same `SetOptionsOptions` fields as the core action: `signers`, `masterWeight`, `thresholds`, `homeDomain`, `allowLockout`, `fee`, and `feeMultiplier`. It resolves `null` on failure and exposes the normalized failure through `error`. `result` records a pending hash after a timeout and `reset()` clears the state.

The composable also exposes `phase` (`"building"`, `"signing"`, `"submitting"`, `"confirming"`, or `"idle"`) and `loading`.
