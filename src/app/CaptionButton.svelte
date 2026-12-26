<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    label: string;
    close?: boolean;
    /** NOTE: Snap Layouts の矩形には WebView のマウスイベントが届かず、`:hover` が動作しない。 */
    hovered?: boolean;
    element?: HTMLButtonElement | undefined;
    onClick: () => void;
    children: Snippet;
  }

  let { label, close = false, hovered = false, element = $bindable(), onClick, children }: Props = $props();
</script>

<button
  type="button"
  class="mx-caption__button"
  class:mx-caption__button--close={close}
  class:mx-caption__button--hover={hovered}
  bind:this={element}
  aria-label={label}
  title={label}
  onclick={onClick}
>
  {@render children()}
</button>

<style>
  .mx-caption__button {
    display: grid;
    place-items: center;
    width: var(--mx-caption-button-width);
    padding: 0;
    border: none;
    background: none;
    color: var(--mx-color-fg-muted);
    cursor: default;
  }

  .mx-caption__button:hover,
  .mx-caption__button--hover {
    background: var(--mx-color-bg-hover);
    color: var(--mx-color-fg);
  }

  .mx-caption__button:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-caption__button--close:hover {
    background: var(--mx-color-caption-close);
    color: var(--mx-color-caption-close-fg);
  }

  .mx-caption__button--close:active {
    background: var(--mx-color-caption-close-active);
    color: var(--mx-color-caption-close-fg);
  }

  .mx-caption__button:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }
</style>
