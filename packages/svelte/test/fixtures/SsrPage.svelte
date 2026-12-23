<!-- A page using every API, rendered on the server as SvelteKit would. -->
<script lang="ts">
  import { untrack } from "svelte"
  import {
    setStellarContext,
    useAddTrustline,
    useContractEvents,
    usePathPayment,
    useSendPayment,
    useSorobanContract,
    useWallet,
    type StellarContextOptions,
    type StellarRuntime,
  } from "../../src/index.js"

  interface Props {
    options: StellarContextOptions
    contractId: string
    expose?: (runtime: StellarRuntime) => void
  }

  const props: Props = $props()
  const runtime = untrack(() => setStellarContext(props.options))
  untrack(() => props.expose?.(runtime))
  const wallet = useWallet()
  const read = useSorobanContract(() => ({ contractId: props.contractId, method: "count" }))
  const events = useContractEvents(() => ({ contractIds: [props.contractId] }))
  const payment = useSendPayment()
  useAddTrustline()
  usePathPayment()
</script>

<p id="network">{runtime.network}</p>
<p id="wallet">{wallet.connected ? wallet.address : "disconnected"}</p>
<p id="read">{read.loading ? "loading" : String(read.data)}</p>
<p id="events">{events.events.length}</p>
<p id="payment">{payment.loading ? "sending" : "idle"}</p>
