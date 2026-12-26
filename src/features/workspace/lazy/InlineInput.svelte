<script lang="ts">
  import { onMount } from 'svelte';

  import { tExplorer } from '@/i18n/explorer';

  import { nameProblem, stemRange } from './name';

  interface Props {
    initial: string;
    dir: boolean;
    siblings: readonly string[];
    self: string | null;
    depth: number;
    oncommit: (name: string) => void;
    oncancel: () => void;
  }

  const { initial, dir, siblings, self, depth, oncommit, oncancel }: Props = $props();

  let input: HTMLInputElement;
  // svelte-ignore state_referenced_locally
  let value = $state(initial);
  /** NOTE: `Enter` の直後に `blur` が届く。 */
  let settled = false;

  let touched = $state(false);
  const problem = $derived(nameProblem(value, siblings, self));
  const shown = $derived(touched ? problem : problem === 'empty' ? null : problem);

  onMount(() => {
    input.focus();
    const [start, end] = stemRange(initial, dir);
    input.setSelectionRange(start, end);
  });

  function settle(run: () => void): void {
    if (settled) return;
    settled = true;
    run();
  }

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.isComposing) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      touched = true;
      if (problem !== null) return;
      settle(() => oncommit(value));
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      settle(oncancel);
    }
  }
</script>

<div class="mx-inline" style:padding-inline-start="calc(var(--mx-space-2) + {depth * 12}px + 30px)">
  <input
    class="mx-inline__input"
    class:mx-inline__input--invalid={shown !== null}
    type="text"
    spellcheck="false"
    autocomplete="off"
    aria-label={tExplorer.nameInput}
    aria-invalid={shown !== null}
    aria-describedby={shown === null ? undefined : 'mx-inline-problem'}
    bind:this={input}
    bind:value
    oninput={() => (touched = true)}
    onkeydown={onKeyDown}
    onblur={() => settle(oncancel)}
  />
  {#if shown !== null}
    <p id="mx-inline-problem" class="mx-inline__problem" role="alert">{tExplorer.nameProblem[shown]}</p>
  {/if}
</div>

<style>
  .mx-inline {
    padding-block: 1px;
    padding-inline-end: var(--mx-space-2);
  }

  .mx-inline__input {
    width: 100%;
    min-width: 0;
    padding: 1px var(--mx-space-1);
    border: 1px solid var(--mx-color-accent);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    font: inherit;

    &:focus-visible {
      outline: none;
    }
  }

  .mx-inline__input--invalid {
    border-color: var(--mx-color-danger);
  }

  .mx-inline__problem {
    margin: 2px 0 0;
    padding: var(--mx-space-1) var(--mx-space-2);
    border: 1px solid var(--mx-color-danger);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg-subtle);
    color: var(--mx-color-fg);
    font-size: var(--mx-font-size-ui-sm);
    white-space: normal;
  }
</style>
