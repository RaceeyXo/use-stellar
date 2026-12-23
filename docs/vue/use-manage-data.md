# useManageData

Creates, updates, and removes small text entries on the connected Stellar account.

```ts
import { useManageData } from "@use-stellar/vue"

const { setData, removeData, loading, error } = useManageData()
await setData("profile", "https://example.com/me")
await removeData("profile")
```

`setData(name, value, fee?)` writes a UTF-8 value and `removeData(name, fee?)` deletes the entry. Names and values are limited to 64 bytes by the core action. Both methods throw the normalized error on failure; `error`, `result`, `phase`, and `loading` describe the latest call. Use `reset()` to clear them.
