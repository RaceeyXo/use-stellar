<script lang="ts">
  import { onMount } from "svelte"
  import {
    availableWallets,
    connect,
    disconnect,
    FREIGHTER_ID,
    isNetworkMismatch,
    refreshAvailableWallets,
    wallet,
  } from "../wallet.svelte"
  import { explorerAccountUrl, friendbotUrl, shortenAddress } from "../links"

  const mismatch = $derived(isNetworkMismatch())

  onMount(() => {
    void refreshAvailableWallets([FREIGHTER_ID])
  })
</script>

<section>
  <h2>Wallet</h2>

  {#if wallet.connected && wallet.address}
    <p class="row">
      <span class="label">{wallet.walletName ?? "wallet"}</span>
      <a href={explorerAccountUrl(wallet.address)} target="_blank" rel="noreferrer">
        {shortenAddress(wallet.address)}
      </a>
    </p>
    <p class="muted">
      network: {wallet.network}
      {#if wallet.walletNetwork}(wallet reports {wallet.walletNetwork}){/if}
    </p>

    {#if mismatch}
      <p class="error">
        Your wallet is on another network. Switch it to testnet before sending anything.
      </p>
    {/if}

    <div class="actions">
      <button onclick={disconnect} disabled={wallet.connecting}>Disconnect</button>
      <a href={friendbotUrl(wallet.address)} target="_blank" rel="noreferrer">
        Fund with testnet friendbot
      </a>
    </div>
  {:else}
    <p class="muted">
      Testnet only. Connect a wallet and the demo reads its balances and payment history.
    </p>
    <div class="actions">
      <button onclick={() => connect(FREIGHTER_ID)} disabled={wallet.connecting}>
        {wallet.connecting ? "Connecting…" : "Connect Freighter"}
      </button>
      {#if availableWallets.length === 0}
        <a href="https://www.freighter.app/" target="_blank" rel="noreferrer">Install Freighter</a>
      {/if}
    </div>
  {/if}

  {#if wallet.error}
    <p class="error">{wallet.error.message}</p>
  {/if}
</section>

<style>
  section {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 1.25rem;
  }

  h2 {
    margin: 0 0 0.75rem;
    font-size: 1rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .row {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    margin: 0 0 0.25rem;
  }

  .label {
    color: var(--muted);
  }

  .muted {
    color: var(--muted);
    margin: 0 0 0.75rem;
    font-size: 0.9rem;
  }

  .actions {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
  }

  .error {
    color: var(--err);
    font-size: 0.9rem;
    margin: 0.75rem 0 0;
  }
</style>
