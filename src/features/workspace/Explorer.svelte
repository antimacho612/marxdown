<script lang="ts">
  import { documentStore } from '@/features/document';
  import { t } from '@/i18n';
  import { runCommand } from '@/lib/commands';
  import { splitPath } from '@/lib/path';

  import { setTreeRootFromFile, treeStore } from './tree.svelte';

  const path = $derived(documentStore.meta?.path ?? null);

  const rootName = $derived(treeStore.root === null ? null : splitPath(treeStore.root).name || treeStore.root);

  async function loadBody() {
    const module = await import('./lazy/ExplorerBody.svelte');
    await module.ready;
    return module;
  }
</script>

<div class="mx-explorer__head">
  <span class="mx-explorer__title">{t.tree.title}</span>
  {#if rootName !== null}
    <span class="mx-explorer__root" title={treeStore.root}>{rootName}</span>
  {/if}
</div>

<div class="mx-explorer">
  {#if treeStore.root === null}
    <div class="mx-explorer__empty">
      <p class="mx-explorer__note">{t.tree.noRoot}</p>

      <button type="button" class="mx-explorer__action" onclick={() => runCommand('folder.open')}>
        {t.tree.openFolder}
      </button>

      {#if path !== null}
        <button
          type="button"
          class="mx-explorer__action mx-explorer__action--secondary"
          onclick={() => void setTreeRootFromFile(path)}
        >
          {t.tree.openCurrentFolder}
        </button>
      {/if}
    </div>
  {:else}
    {#await loadBody()}
      <p class="mx-explorer__note">{t.tree.loading}</p>
    {:then module}
      <module.default />
    {:catch}
      <p class="mx-explorer__note">{t.tree.failed}</p>
    {/await}
  {/if}
</div>

<style>
  .mx-explorer__head {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--mx-space-2);
    height: 28px;
    padding-inline: var(--mx-space-3);
    border-bottom: 1px solid var(--mx-color-border-subtle);
  }

  .mx-explorer__title {
    flex: none;
    color: var(--mx-color-fg-muted);
    font-size: var(--mx-font-size-ui-sm);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .mx-explorer__root {
    min-width: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mx-explorer {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .mx-explorer__note {
    margin: 0;
    padding: var(--mx-space-3);
    color: var(--mx-color-fg-subtle);
  }

  .mx-explorer__empty {
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-2);
    min-height: 0;
    padding-bottom: var(--mx-space-3);
    overflow-y: auto;
  }

  .mx-explorer__empty .mx-explorer__note {
    padding-bottom: 0;
  }

  .mx-explorer__action {
    margin-inline: var(--mx-space-3);
    padding: var(--mx-space-2);
    border: 1px solid transparent;
    border-radius: var(--mx-radius);
    background: var(--mx-color-accent);
    color: var(--mx-color-accent-fg);
    font: inherit;
    font-size: var(--mx-font-size-ui);
    cursor: pointer;
  }

  .mx-explorer__action--secondary {
    border-color: var(--mx-color-border);
    background: var(--mx-color-bg-subtle);
    color: var(--mx-color-fg);
  }

  .mx-explorer__action:hover {
    background: var(--mx-color-accent-hover);
  }

  .mx-explorer__action:active {
    background: var(--mx-color-accent-active);
  }

  .mx-explorer__action--secondary:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-explorer__action--secondary:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-explorer__action:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: 2px;
  }
</style>
