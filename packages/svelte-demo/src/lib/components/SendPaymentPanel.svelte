<script lang="ts">
  import {
    isValidStellarAddress,
    sendPayment,
    toStellarError,
    type SendPaymentResult,
    type StellarError,
    type SubmissionPhase,
  } from "use-stellar/core"
  import { demoRuntime, isNetworkMismatch, wallet } from "../wallet.svelte"
  import { explorerTransactionUrl } from "../links"

  let { onSent }: { onSent: () => void } = $props()

  let destination = $state("")
  let amount = $state("")
  let memo = $state("")
  let sending = $state(false)
  let phase = $state<SubmissionPhase | null>(null)
  let error = $state<StellarError | null>(null)
  let result = $state<SendPaymentResult | null>(null)

  const destinationValid = $derived(destination.trim() === "" || isValidStellarAddress(destination.trim()))
  const amountValid = $derived(amount.trim() === "" || Number(amount) > 0)
  const canSend = $derived(
    wallet.connected &&
      destination.trim() !== "" &&
      Number(amount) > 0 &&
      destinationValid &&
      !isNetworkMismatch() &&
      !sending
  )

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    if (!canSend) return

    sending = true
    phase = null
    error = null
    result = null
    try {
      const sent = await sendPayment(
        // The demo's runtime is the same narrow shape the React and Vue
        // providers hand the action: network, wallet, query store.
        { ...demoRuntime, onPhase: next => (phase = next) },
        {
          to: destination.trim(),
          amount: amount.trim(),
          asset: "XLM",
          memo: memo.trim() ? { type: "text", value: memo.trim() } : undefined,
        }
      )
      result = sent
      amount = ""
      memo = ""
      onSent()
    } catch (cause) {
      error = toStellarError(cause)
    } finally {
      sending = false
      phase = null
    }
  }
</script>

<section>
  <h2>Send XLM</h2>

  {#if !wallet.connected}
    <p class="muted">Connect a wallet to send a testnet payment.</p>
  {:else}
    <form onsubmit={submit}>
      <label>
        <span>Destination</span>
        <input bind:value={destination} placeholder="G…" autocomplete="off" spellcheck="false" />
      </label>
      {#if !destinationValid}
        <p class="hint error">That is not a valid Stellar account address.</p>
      {/if}

      <label>
        <span>Amount (XLM)</span>
        <input bind:value={amount} inputmode="decimal" placeholder="1.5" autocomplete="off" />
      </label>
      {#if !amountValid}
        <p class="hint error">Enter an amount greater than 0.</p>
      {/if}

      <label>
        <span>Memo (optional, text)</span>
        <input bind:value={memo} placeholder="thanks" autocomplete="off" maxlength="28" />
      </label>

      {#if isNetworkMismatch()}
        <p class="hint error">Switch your wallet to testnet before sending.</p>
      {/if}

      <button type="submit" disabled={!canSend}>
        {sending ? `Sending${phase ? ` (${phase})` : "…"}` : "Send payment"}
      </button>
    </form>
  {/if}

  {#if error}
    <p class="error">{error.message}</p>
  {/if}

  {#if result}
    <p class="ok">
      {result.status}:
      <a href={explorerTransactionUrl(result.hash)} target="_blank" rel="noreferrer">
        {result.hash.slice(0, 12)}…
      </a>
    </p>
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

  form {
    display: grid;
    gap: 0.75rem;
  }

  label {
    display: grid;
    gap: 0.3rem;
    font-size: 0.85rem;
    color: var(--muted);
  }

  button {
    justify-self: start;
  }

  .hint {
    margin: -0.4rem 0 0;
    font-size: 0.8rem;
  }

  .muted {
    color: var(--muted);
    margin: 0;
    font-size: 0.9rem;
  }

  .error {
    color: var(--err);
    font-size: 0.9rem;
    margin: 0.75rem 0 0;
  }

  .ok {
    color: var(--ok);
    font-size: 0.9rem;
    margin: 0.75rem 0 0;
  }
</style>
