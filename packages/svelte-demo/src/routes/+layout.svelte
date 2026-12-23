<script lang="ts">
  let { children } = $props()
</script>

<main>
  {@render children()}
</main>

<style>
  :global(:root) {
    color-scheme: dark;
    --bg: #0b0e14;
    --panel: #131822;
    --border: #232b3a;
    --text: #e6ebf5;
    --muted: #93a0b8;
    --accent: #7c5cff;
    --ok: #3ddc97;
    --err: #ff6b6b;
  }

  :global(body) {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family:
      ui-sans-serif,
      system-ui,
      -apple-system,
      "Segoe UI",
      sans-serif;
    line-height: 1.5;
  }

  :global(a) {
    color: var(--accent);
  }

  :global(button) {
    font: inherit;
    color: var(--text);
    background: var(--accent);
    border: 0;
    border-radius: 8px;
    padding: 0.5rem 0.9rem;
    cursor: pointer;
  }

  :global(button:disabled) {
    opacity: 0.5;
    cursor: not-allowed;
  }

  :global(input) {
    font: inherit;
    color: var(--text);
    background: #0b0e14;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.5rem 0.7rem;
    width: 100%;
    box-sizing: border-box;
  }

  main {
    max-width: 60rem;
    margin: 0 auto;
    padding: 2.5rem 1.25rem 4rem;
  }

  @media (prefers-color-scheme: light) {
    :global(:root) {
      color-scheme: light;
      --bg: #f6f7fb;
      --panel: #ffffff;
      --border: #dfe3ee;
      --text: #131822;
      --muted: #5c6b85;
    }

    :global(input) {
      background: #ffffff;
    }
  }
</style>
