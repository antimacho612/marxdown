<!-- NOTE: 渡された `class` には Svelte のスコープが付かないため、渡す側は `:global()` で書く。 -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends HTMLButtonAttributes {
    element?: HTMLButtonElement | undefined;
    class?: string | undefined;
    children: Snippet;
  }

  let { element = $bindable(), class: extra, children, ...rest }: Props = $props();
</script>

<button type="button" class={['mx-statusbar__button', extra]} bind:this={element} {...rest}>
  {@render children()}
</button>

<style>
  .mx-statusbar__button {
    align-self: stretch;
    display: inline-flex;
    align-items: center;
    padding: 0 var(--mx-space-2);
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .mx-statusbar__button:hover,
  .mx-statusbar__button[aria-expanded='true'] {
    background: var(--mx-color-bg-hover);
    color: var(--mx-color-fg);
  }

  .mx-statusbar__button:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-statusbar__button:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }
</style>
