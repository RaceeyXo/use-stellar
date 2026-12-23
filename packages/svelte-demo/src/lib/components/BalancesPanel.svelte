<script lang="ts">
  import { fetchAccount } from "use-stellar/core"
  import { networkConfig } from "../config"
  import { assetLabel } from "../links"
  import { createQuery } from "../query.svelte"

  let { address, reload = 0 }: { address: string; reload?: number } = $props()

  const account = createQuery(signal => fetchAccount(networkConfig, { address }, { signal }))

  // Re-read whenever the demo switches accounts or a payment lands.
  $effect(() => {
    void address
    void reload
    void account.load()
  })
</script>

<section>
  <header>
    <h2>Balances</h2>
    <button onclick={() => account.load()} disabled={account.loading}>
      {account.loading ? "Loading…" : "Refresh"}
    </button>
  </header>

  {#if account.error}
    <p class="error">
      {account.error.message}
      {#if account.error.code === "ACCOUNT_NOT_FOUND"}
        — fund the account with the friendbot link above, then refresh.
      {/if}
    </p>
  {:else if account.data}
    <ul>
      {#each account.data.balances as balance (assetLabel(balance.asset))}
        <li>
          <span class="amount">{balance.balance}</span>
          <span class="asset">{assetLabel(balance.asset)}</span>
        </li>
      {/each}
    </ul>
    <p class="muted">sequence: {account.data.sequence}</p>
  {:else}
    <p class="muted">No balances yet.</p>
  {/if}
</section>

<style>
  section {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 1.25rem;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.75rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }

  li {
    display: flex;
    justify-content: space-between;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.5rem;
  }

  .amount {
    font-variant-numeric: tabular-nums;
  }

  .asset,
  .muted {
    color: var(--muted);
    font-size: 0.9rem;
  }

  .muted {
    margin: 0.75rem 0 0;
  }

  .error {
    color: var(--err);
    font-size: 0.9rem;
    margin: 0;
  }
</style>
