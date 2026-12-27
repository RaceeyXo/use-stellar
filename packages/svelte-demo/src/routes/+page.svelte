<script lang="ts">
  import BalancesPanel from "#lib/components/BalancesPanel.svelte"
  import PaymentsPanel from "#lib/components/PaymentsPanel.svelte"
  import SendPaymentPanel from "#lib/components/SendPaymentPanel.svelte"
  import WalletPanel from "#lib/components/WalletPanel.svelte"
  import { NETWORK } from "#lib/config.ts"
  import { wallet } from "#lib/wallet.svelte.ts"

  // Bumped after a successful payment so the balance and history panels re-read.
  let reload = $state(0)

  const address = $derived(wallet.connected ? wallet.address : null)
</script>

<svelte:head>
  <title>@use-stellar/svelte demo (testnet)</title>
  <meta name="description" content="SvelteKit demo for @use-stellar/svelte, testnet only." />
</svelte:head>

<header>
  <h1>@use-stellar/svelte</h1>
  <p>
    SvelteKit demo on <strong>{NETWORK}</strong>. Connect Freighter, read balances and payments,
    then send a payment. Svelte 5 runes throughout: no stores, no React.
  </p>
</header>

<div class="grid">
  <WalletPanel />
  {#if address}
    <BalancesPanel {address} {reload} />
    <SendPaymentPanel onSent={() => (reload += 1)} />
    <PaymentsPanel {address} {reload} />
  {:else}
    <p class="empty">Connect a wallet to see balances, payment history, and the send form.</p>
  {/if}
</div>

<style>
  header {
    margin-bottom: 2rem;
  }

  h1 {
    margin: 0 0 0.5rem;
    font-size: 1.75rem;
  }

  header p {
    margin: 0;
    color: var(--muted);
    max-width: 46rem;
  }

  .grid {
    display: grid;
    gap: 1.25rem;
  }

  .empty {
    color: var(--muted);
    border: 1px dashed var(--border);
    border-radius: 12px;
    padding: 1.25rem;
    margin: 0;
  }
</style>
