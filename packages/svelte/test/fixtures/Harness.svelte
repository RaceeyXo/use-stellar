<!-- Creates a Stellar context and runs `setup` inside it, as a root layout would. -->
<script lang="ts">
  import { untrack } from "svelte"
  import { setStellarContext, type StellarContextOptions, type StellarRuntime } from "../../src/index.js"

  interface Props {
    options?: StellarContextOptions | StellarRuntime
    setup: () => unknown
    expose: (captured: { runtime: StellarRuntime; value: unknown }) => void
  }

  const props: Props = $props()
  // Read once, at initialisation, as a root layout reads its options.
  untrack(() => {
    const runtime = setStellarContext(props.options ?? {})
    props.expose({ runtime, value: props.setup() })
  })
</script>
