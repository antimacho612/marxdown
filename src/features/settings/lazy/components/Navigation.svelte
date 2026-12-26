<script lang="ts">
  import { tSettings } from '@/i18n/settings';
  import Icon, { type IconName } from '@/lib/Icon.svelte';
  import { getPlatform } from '@/platform';

  import type { CategoryId } from '../layout';

  const ICONS: Record<CategoryId, IconName> = {
    application: 'appearance',
    preview: 'preview',
    editor: 'editor',
    markdown: 'markdown',
    explorer: 'folder',
    outline: 'outline',
  };

  interface Props {
    items: readonly { id: CategoryId; label: string }[];
    selected?: CategoryId;
    onSelectionChange?: (id: CategoryId) => void;
  }

  let { items, selected, onSelectionChange }: Props = $props();
</script>

<nav class="mx-settings__nav" aria-label={tSettings.title}>
  <div class="mx-settings__categories">
    {#each items as item (item.id)}
      <button
        type="button"
        class="mx-settings__category"
        class:mx-settings__category--current={selected === item.id}
        aria-current={selected === item.id ? 'true' : undefined}
        onclick={() => onSelectionChange?.(item.id)}
      >
        <Icon name={ICONS[item.id]} />
        <span>{item.label}</span>
      </button>
    {/each}
  </div>

  <footer>
    <button type="button" class="mx-settings__openjson" onclick={() => void getPlatform().settings.openSettingsFile()}>
      {tSettings.edit}↗
    </button>
  </footer>
</nav>

<style>
  .mx-settings__nav {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    border-inline-end: 1px solid var(--mx-color-border-subtle);

    .mx-settings__categories {
      flex: 1 1 auto;
      display: flex;
      overflow-y: auto;
      flex-direction: column;
      padding: var(--mx-space-3) var(--mx-space-2);
      gap: 2px;
    }

    footer {
      flex: 0 0 auto;
      display: grid;
      place-items: center;
      border-top: 1px solid var(--mx-color-border-subtle);
      padding: var(--mx-space-2);
    }
  }

  .mx-settings__category {
    display: flex;
    align-items: center;
    gap: var(--mx-space-2);
    padding: var(--mx-space-2) var(--mx-space-3);
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    text-align: start;
    cursor: default;

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }

    &:active {
      background: var(--mx-color-bg-inset);
    }
  }

  .mx-settings__category--current,
  .mx-settings__category--current:hover {
    background: var(--mx-color-bg-inset);
    box-shadow: var(--mx-current-marker);
    color: var(--mx-color-fg);
    font-weight: 600;
  }

  .mx-settings__category--current :global(.mx-icon) {
    color: var(--mx-color-accent);
  }

  .mx-settings__openjson {
    padding: var(--mx-space-2) var(--mx-space-3);
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    text-align: start;
    cursor: default;

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }

    &:active {
      background: var(--mx-color-bg-inset);
    }
  }
</style>
