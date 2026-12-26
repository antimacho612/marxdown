<script lang="ts">
  import { t } from '@/i18n';
  import { tExplorer } from '@/i18n/explorer';
  import Icon from '@/lib/Icon.svelte';

  import { collapseAll, reloadTree, treeStore } from '../tree.svelte';
  import { startCreate } from './actions';
  import { filterStore } from './filter.svelte';

  const overridden = $derived(filterStore.extensions.length > 0);

  let row: HTMLElement | null = $state(null);
  let input: HTMLInputElement | null = $state(null);
  let extensionsButton: HTMLButtonElement | null = $state(null);

  let stop = $state(0);

  $effect(() => {
    if (filterStore.extensionsOpen) input?.focus();
  });

  $effect(() => {
    for (const [index, item] of buttons().entries()) item.tabIndex = index === stop ? 0 : -1;
  });

  function buttons(): HTMLButtonElement[] {
    return [...(row?.querySelectorAll<HTMLButtonElement>('.mx-etoolbar__button') ?? [])];
  }

  /** 機能しない理由を読み取れるよう、`aria-disabled` のボタンも移動先に含める。 */
  function onKeyDown(event: KeyboardEvent): void {
    const items = buttons();
    const from = items.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;

    const to =
      event.key === 'ArrowRight'
        ? (from + 1) % items.length
        : event.key === 'ArrowLeft'
          ? (from - 1 + items.length) % items.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : -1;
    if (to < 0) return;

    stop = to;
    items[to]?.focus();
    event.preventDefault();
  }

  function resetTreeFocus(): void {
    treeStore.focusPath = null;
  }

  function toggleMarkdownOnly(): void {
    if (overridden) return;
    filterStore.markdownOnly = !filterStore.markdownOnly;
    resetTreeFocus();
  }

  function toggleExtensions(): void {
    if (!filterStore.extensionsOpen) {
      filterStore.extensionsOpen = true;
      return;
    }
    filterStore.extensionsOpen = false;
    filterStore.extensionsInput = '';
    resetTreeFocus();
  }

  function onInput(value: string): void {
    filterStore.extensionsInput = value;
    resetTreeFocus();
  }

  function onInputKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    filterStore.extensionsOpen = false;
    extensionsButton?.focus();
    event.stopPropagation();
  }
</script>

<div class="mx-etoolbar">
  <div
    class="mx-etoolbar__row"
    role="toolbar"
    tabindex="-1"
    aria-label={t.tree.toolbar}
    bind:this={row}
    onkeydown={onKeyDown}
  >
    <button
      type="button"
      class="mx-etoolbar__button"
      aria-label={tExplorer.newFile}
      title={tExplorer.newFile}
      onclick={() => void startCreate(false)}
    >
      <Icon name="document-plus" />
    </button>

    <button
      type="button"
      class="mx-etoolbar__button"
      aria-label={tExplorer.newFolder}
      title={tExplorer.newFolder}
      onclick={() => void startCreate(true)}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path
          d="M2.4 4.2h4l1.3 1.5h5.9v6.9H2.4Z M8 7.6v3.4 M6.3 9.3h3.4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <span class="mx-etoolbar__separator" aria-hidden="true"></span>

    <!-- NOTE: `disabled` ではフォーカスを受けられず、機能しない理由を読み取れない。 -->
    <button
      type="button"
      class="mx-etoolbar__button"
      class:mx-etoolbar__button--on={filterStore.markdownOnly && !overridden}
      aria-pressed={filterStore.markdownOnly}
      aria-disabled={overridden}
      aria-label={t.tree.markdownOnly}
      title={overridden
        ? t.tree.markdownOnlyOverridden
        : t.tree.toggleState(t.tree.markdownOnly, filterStore.markdownOnly)}
      onclick={toggleMarkdownOnly}
    >
      <Icon name="markdown" />
    </button>

    <button
      type="button"
      class="mx-etoolbar__button"
      class:mx-etoolbar__button--on={overridden}
      bind:this={extensionsButton}
      aria-pressed={overridden}
      aria-expanded={filterStore.extensionsOpen}
      aria-label={t.tree.extensions}
      title={t.tree.toggleState(t.tree.extensions, overridden)}
      onclick={toggleExtensions}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path
          d="M2.4 3.4h11.2L9.2 8.8v4.2l-2.4 1.2V8.8Z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <span class="mx-etoolbar__separator" aria-hidden="true"></span>

    <button
      type="button"
      class="mx-etoolbar__button"
      aria-label={tExplorer.refresh}
      title={tExplorer.refresh}
      onclick={() => void reloadTree()}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path
          d="M12.9 7.2A5 5 0 1 0 11.6 11.5 M13.2 3.4v3.9H9.3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <button
      type="button"
      class="mx-etoolbar__button"
      aria-label={tExplorer.collapseAll}
      title={tExplorer.collapseAll}
      onclick={() => {
        collapseAll();
        resetTreeFocus();
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path
          d="M3.4 2.6h9.2v10.8H3.4Z M5.8 8h4.4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  </div>

  {#if filterStore.extensionsOpen}
    <input
      type="text"
      class="mx-etoolbar__input"
      bind:this={input}
      value={filterStore.extensionsInput}
      spellcheck="false"
      autocomplete="off"
      aria-label={t.tree.extensionsInput}
      placeholder={t.tree.extensionsPlaceholder}
      oninput={(event) => onInput(event.currentTarget.value)}
      onkeydown={onInputKeyDown}
    />
  {/if}
</div>

<style>
  .mx-etoolbar {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-1);
    padding: 2px var(--mx-space-2) var(--mx-space-1);
    border-bottom: 1px solid var(--mx-color-border-subtle);
  }

  .mx-etoolbar__row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--mx-space-1);
  }

  .mx-etoolbar__separator {
    align-self: center;
    width: 1px;
    height: 14px;
    margin-inline: 2px;
    background: var(--mx-color-border-subtle);
  }

  .mx-etoolbar__button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-muted);
    cursor: pointer;

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }

    &:active {
      background: var(--mx-color-bg-inset);
    }

    &:focus-visible {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: -2px;
    }

    &[aria-disabled='true'] {
      color: var(--mx-color-fg-subtle);
      cursor: default;

      &:hover {
        background: none;
        color: var(--mx-color-fg-subtle);
      }
    }
  }

  .mx-etoolbar__button--on {
    background: color-mix(in srgb, var(--mx-color-accent) 14%, transparent);
    color: var(--mx-color-accent);

    &:hover {
      background: color-mix(in srgb, var(--mx-color-accent) 22%, transparent);
      color: var(--mx-color-accent);
    }
  }

  .mx-etoolbar__input {
    width: 100%;
    min-width: 0;
    padding: var(--mx-space-1) var(--mx-space-2);
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    font: inherit;
    font-size: var(--mx-font-size-ui);

    &:focus-visible {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: -1px;
    }
  }
</style>
