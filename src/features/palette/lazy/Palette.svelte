<script lang="ts">
  import { splitShortcutKeys } from '@/lib/shortcuts';

  import { fuzzyFilter } from './fuzzy';

  export interface PaletteItem {
    id: string;
    label: string;
    keywords?: string;
    detail?: string;
    shortcut?: string;
    depth?: number;
  }

  interface Props {
    label: string;
    placeholder: string;
    items: readonly PaletteItem[];
    note?: string;
    emptyText: string;
    noMatchText: string;
    onselect: (id: string) => void;
    onclose: () => void;
  }

  const { label, placeholder, items, note, emptyText, noMatchText, onselect, onclose }: Props = $props();

  const SHOWN = 50;

  let query = $state('');
  let selected = $state(0);
  let input: HTMLInputElement | null = $state(null);
  let list: HTMLElement | null = $state(null);

  const matches = $derived(
    fuzzyFilter(items, query, (item) =>
      item.keywords === undefined ? [item.label] : [item.label, item.keywords],
    ).slice(0, SHOWN),
  );

  let seenQuery = '';

  $effect(() => {
    if (query === seenQuery) return;
    seenQuery = query;
    selected = 0;
  });

  $effect(() => {
    list?.querySelectorAll('button')[selected]?.scrollIntoView({ block: 'nearest' });
  });

  $effect(() => {
    input?.focus();
  });

  function commit(offset: number): void {
    const item = matches[offset];
    if (!item) return;
    // NOTE: 実行の結果がパレットの下に隠れないよう、先に閉じる。
    onclose();
    onselect(item.id);
  }

  function onKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown': {
        selected = Math.min(selected + 1, matches.length - 1);
        break;
      }
      case 'ArrowUp': {
        selected = Math.max(selected - 1, 0);
        break;
      }
      case 'Home': {
        selected = 0;
        break;
      }
      case 'End': {
        selected = matches.length - 1;
        break;
      }
      case 'Enter': {
        commit(selected);
        break;
      }
      case 'Escape': {
        onclose();
        break;
      }
      default: {
        return;
      }
    }

    event.preventDefault();
  }
</script>

<div class="mx-palette" role="dialog" aria-modal="true" aria-label={label} data-tauri-drag-region="ignore">
  <input
    bind:this={input}
    bind:value={query}
    class="mx-palette__input"
    type="text"
    role="combobox"
    aria-expanded="true"
    aria-controls="mx-palette-list"
    aria-label={label}
    {placeholder}
    spellcheck="false"
    autocomplete="off"
    onkeydown={onKeyDown}
  />

  {#if note}
    <p class="mx-palette__note">{note}</p>
  {/if}

  {#if matches.length === 0}
    <p class="mx-palette__empty">{items.length === 0 ? emptyText : noMatchText}</p>
  {:else}
    <div class="mx-palette__list" id="mx-palette-list" role="listbox" bind:this={list}>
      {#each matches as item, offset (item.id)}
        <button
          type="button"
          role="option"
          tabindex="-1"
          aria-selected={offset === selected}
          class:mx-palette__item--selected={offset === selected}
          style:padding-inline-start="calc(var(--mx-space-3) + {(item.depth ?? 0) * 12}px)"
          onclick={() => commit(offset)}
        >
          <span class="mx-palette__text">{item.label}</span>
          {#if item.detail}
            <span class="mx-palette__detail">{item.detail}</span>
          {/if}
          {#if item.shortcut}
            <span class="mx-palette__shortcut">
              {#each splitShortcutKeys(item.shortcut) as key (key)}<kbd>{key}</kbd>{/each}
            </span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .mx-palette {
    position: fixed;
    top: calc(var(--mx-titlebar-height) + var(--mx-space-4));
    left: 50%;
    translate: -50% 0;
    z-index: 50;

    display: flex;
    flex-direction: column;
    width: min(560px, 90vw);
    max-height: 60vh;
    padding: var(--mx-space-2);
    border: 1px solid var(--mx-color-border);
    border-radius: calc(var(--mx-radius-sm) + var(--mx-space-2));
    background: var(--mx-color-bg-subtle);
    box-shadow: var(--mx-shadow-1);
    font-size: var(--mx-font-size-ui);
    animation: mx-palette-in 100ms ease-out;
  }

  @keyframes mx-palette-in {
    from {
      opacity: 0;
      translate: -50% -4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mx-palette {
      animation: none;
    }
  }

  .mx-palette__input {
    flex: none;
    padding: var(--mx-space-2);
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    font: inherit;
  }

  .mx-palette__input:focus-visible {
    outline: none;
    border-color: var(--mx-color-accent);
  }

  .mx-palette__note {
    margin: var(--mx-space-2) 0 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
  }

  .mx-palette__empty {
    margin: 0;
    padding: var(--mx-space-3);
    color: var(--mx-color-fg-muted);
  }

  .mx-palette__list {
    margin: var(--mx-space-2) 0 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .mx-palette__list button {
    display: flex;
    align-items: center;
    width: 100%;
    padding-block: 4px;
    padding-inline-end: var(--mx-space-3);
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .mx-palette__list button:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-palette__list button:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-palette__list button:hover :is(.mx-palette__detail, .mx-palette__shortcut) {
    color: var(--mx-color-fg-muted);
  }

  .mx-palette__item--selected {
    box-shadow: var(--mx-current-marker);
    background: var(--mx-color-bg-inset);
    color: var(--mx-color-fg);
  }

  .mx-palette__text {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mx-palette__detail {
    flex: none;
    margin-inline-start: var(--mx-space-2);
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
  }

  .mx-palette__shortcut {
    display: inline-flex;
    flex: none;
    gap: var(--mx-space-1);
    margin-inline-start: var(--mx-space-2);
    color: var(--mx-color-fg-subtle);
  }
</style>
