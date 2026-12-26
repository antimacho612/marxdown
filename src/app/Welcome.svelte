<script lang="ts">
  import { recentStore } from '@/features/workspace';
  import { t } from '@/i18n';
  import { runCommand, shortcutOf } from '@/lib/commands';
  import Icon from '@/lib/Icon.svelte';
  import Mark from '@/lib/Mark.svelte';
  import { splitPath } from '@/lib/path';
  import { formatShortcut } from '@/lib/shortcuts';

  const RECENT_SHOWN = 6;

  const shown = $derived(recentStore.entries.slice(0, RECENT_SHOWN));
</script>

<div class="mx-welcome mx-over-main">
  <div class="mx-welcome__panel">
    <h1 class="mx-welcome__title">
      <Mark size={30} />
      {t.welcome.title}
    </h1>

    <button type="button" class="mx-welcome__action" onclick={() => runCommand('document.open')}>
      <Icon name="document" />
      <span>{t.welcome.openFile}</span>
      <kbd>{formatShortcut(shortcutOf('document.open') ?? '')}</kbd>
    </button>

    <button type="button" class="mx-welcome__action" onclick={() => runCommand('folder.open')}>
      <Icon name="folder" />
      <span>{t.welcome.openFolder}</span>
      <kbd>{formatShortcut(shortcutOf('folder.open') ?? '')}</kbd>
    </button>

    <button type="button" class="mx-welcome__action" onclick={() => runCommand('document.new')}>
      <Icon name="document-plus" />
      <span>{t.welcome.newFile}</span>
      <kbd>{formatShortcut(shortcutOf('document.new') ?? '')}</kbd>
    </button>

    <section class="mx-welcome__recent">
      <h2 class="mx-welcome__heading">{t.welcome.recent}</h2>
      {#if shown.length === 0}
        <p class="mx-welcome__empty">{t.welcome.noRecent}</p>
      {:else}
        <ul class="mx-welcome__list">
          {#each shown as entry (entry.path)}
            {@const split = splitPath(entry.path)}
            <li>
              <button
                type="button"
                class="mx-welcome__item"
                onclick={() => runCommand('document.openPath', entry.path)}
                title={entry.path}
              >
                <Icon name="document-text" size={14} />
                <span class="mx-welcome__item-name">{split.name}</span>
                <!-- NOTE: `direction: rtl` の中ではパスの両端の記号が並べ替わるため、`<bdi>` で分離する。 -->
                <span class="mx-welcome__item-dir"><bdi dir="ltr">{split.dir}</bdi></span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <p class="mx-welcome__hint">{t.welcome.dropHint}</p>
    <p class="mx-welcome__hint">{t.welcome.cliHint} <code>marxdown &lt;file.md&gt;</code></p>
  </div>
</div>

<style>
  .mx-welcome {
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 30rem);
    place-content: safe center;
    background: var(--mx-color-bg);
    overflow: auto;
  }

  .mx-welcome__panel {
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-3);
    width: 100%;
    padding: var(--mx-space-10) var(--mx-space-6);
  }

  .mx-welcome__title {
    display: flex;
    align-items: center;
    gap: var(--mx-space-3);
    margin: 0 0 var(--mx-space-4);
    font-size: var(--mx-font-size-title);
    font-weight: 650;
    letter-spacing: -0.01em;
    color: var(--mx-color-fg);
  }

  .mx-welcome__heading {
    margin: var(--mx-space-5) 0 var(--mx-space-2);
    font-size: var(--mx-font-size-ui-sm);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--mx-color-fg-subtle);
  }

  .mx-welcome__action {
    display: flex;
    align-items: center;
    gap: var(--mx-space-3);
    padding: var(--mx-space-2) var(--mx-space-3);
    margin-inline: calc(-1 * var(--mx-space-3));
    border: none;
    border-radius: var(--mx-radius);
    background: none;
    color: var(--mx-color-accent);
    font: inherit;
    font-size: var(--mx-font-size-ui);
    text-align: start;
    cursor: pointer;
  }

  .mx-welcome__action > kbd {
    margin-inline-start: auto;
  }

  .mx-welcome__list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .mx-welcome__item {
    display: flex;
    align-items: center;
    gap: var(--mx-space-2);
    width: 100%;
    padding: var(--mx-space-1) var(--mx-space-3);
    margin-inline: calc(-1 * var(--mx-space-3));
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg);
    font: inherit;
    font-size: var(--mx-font-size-ui);
    text-align: start;
    cursor: pointer;
  }

  .mx-welcome__item-name {
    flex: none;
  }

  .mx-welcome__item > :global(.mx-icon) {
    color: var(--mx-color-fg-subtle);
  }

  .mx-welcome__item:hover > :global(.mx-icon) {
    color: var(--mx-color-fg-muted);
  }

  .mx-welcome__item-dir {
    flex: 1;
    min-width: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    direction: rtl;
    text-align: start;
  }

  .mx-welcome__action:hover,
  .mx-welcome__item:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-welcome__item:hover .mx-welcome__item-dir {
    color: var(--mx-color-fg-muted);
  }

  .mx-welcome__action:active,
  .mx-welcome__item:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-welcome__action:focus-visible,
  .mx-welcome__item:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }

  .mx-welcome__empty,
  .mx-welcome__hint {
    margin: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui);
  }

  .mx-welcome__hint:first-of-type {
    margin-top: var(--mx-space-5);
  }
</style>
