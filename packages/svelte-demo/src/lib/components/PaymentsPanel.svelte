<script lang="ts">
  import { fetchPaymentsPage } from "use-stellar/core"
  import { networkConfig } from "../config"
  import { assetLabel, explorerTransactionUrl, formatTime, shortenAddress } from "../links"
  import { createQuery } from "../query.svelte"

  let { address, reload = 0 }: { address: string; reload?: number } = $props()

  const PAGE_SIZE = 10

  const payments = createQuery(signal =>
    fetchPaymentsPage(networkConfig, { address, limit: PAGE_SIZE, order: "desc" }, { signal })
  )

  $effect(() => {
    void address
    void reload
    void payments.load()
  })
</script>

<section>
  <header>
    <h2>Payments</h2>
    <button onclick={() => payments.load()} disabled={payments.loading}>
      {payments.loading ? "Loading…" : "Refresh"}
    </button>
  </header>

  {#if payments.error}
    <p class="error">{payments.error.message}</p>
  {:else if payments.data && payments.data.records.length > 0}
    <ul>
      {#each payments.data.records as payment (payment.id)}
        <li>
          <span class="direction {payment.direction}">
            {payment.direction === "incoming" ? "in" : "out"}
          </span>
          <span class="amount">{payment.amount} {assetLabel(payment.asset)}</span>
          <span class="counterparty">
            {shortenAddress(payment.direction === "incoming" ? payment.from : payment.to)}
          </span>
          <span class="type">{payment.type}</span>
          <time datetime={payment.createdAt}>{formatTime(payment.createdAt)}</time>
          <a href={explorerTransactionUrl(payment.txHash)} target="_blank" rel="noreferrer">tx</a>
        </li>
      {/each}
    </ul>
    {#if payments.data.hasNext}
      <p class="muted">Showing the {PAGE_SIZE} most recent payments.</p>
    {/if}
  {:else if payments.data}
    <p class="muted">No payments on this account yet.</p>
  {:else}
    <p class="muted">Nothing loaded.</p>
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
    display: grid;
    grid-template-columns: 2.5rem 1fr auto auto;
    gap: 0.75rem;
    align-items: baseline;
    font-size: 0.9rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.5rem;
  }

  .direction {
    color: var(--err);
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.06em;
  }

  .direction.incoming {
    color: var(--ok);
  }

  .amount {
    font-variant-numeric: tabular-nums;
  }

  .counterparty,
  .type,
  time,
  .muted {
    color: var(--muted);
  }

  .muted {
    margin: 0.75rem 0 0;
    font-size: 0.85rem;
  }

  .error {
    color: var(--err);
    font-size: 0.9rem;
    margin: 0;
  }
</style>
