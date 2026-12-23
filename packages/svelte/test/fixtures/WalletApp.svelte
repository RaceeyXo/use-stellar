<!-- A root that owns a runtime and renders a wallet reader below it. -->
<script lang="ts">
  import { untrack } from "svelte"
  import { setStellarContext, type StellarRuntime } from "../../src/index.js"
  import WalletReader from "./WalletReader.svelte"

  interface Props {
    expose: (runtime: StellarRuntime) => void
  }

  const props: Props = $props()
  untrack(() => props.expose(setStellarContext({ network: "testnet" })))
</script>

<WalletReader />
