<!-- A child that only reads the wallet, to show context state reaching it. -->
<script lang="ts">
  import { useWallet } from "../../src/index.js"

  const wallet = useWallet()
</script>

<p data-testid="address">{wallet.connected ? wallet.address : "disconnected"}</p>
