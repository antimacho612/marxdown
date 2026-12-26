<script lang="ts">
  import { tick } from 'svelte';

  import { documentStore } from '@/features/document';
  import { settingsStore } from '@/features/settings';
  import { t } from '@/i18n';
  import ChevronIcon from '@/lib/ChevronIcon.svelte';
  import Icon from '@/lib/Icon.svelte';
  import { isMarkdownPath } from '@/lib/path';
  import type { DirEntry } from '@/platform';

  import { openPathInSatellite } from '../new-window';
  import { registerExplorerFocus } from '../show-explorer';
  import { openPathInNewTab } from '../tabs.svelte';
  import { toggleDir, treeStore } from '../tree.svelte';
  import { commitCreate, commitRename, siblingNames } from './actions';
  import FileTree from './FileTree.svelte';
  import { visibleEntries } from './filter.svelte';
  import InlineInput from './InlineInput.svelte';
  import { isCut, selection, selectOnly, selectRange, toggleSelected } from './selection.svelte';
  import { keepTabOf, openPathInTemporaryTab } from './temporary-tab.svelte';
  import { consumeDragClick, pressItem } from './tree-drag';
  import { handleTreeKey } from './tree-keys';

  interface Props {
    dir?: string;
    depth?: number;
  }

  const { dir, depth = 0 }: Props = $props();

  const path = $derived(dir ?? treeStore.root ?? '');
  const loaded = $derived(treeStore.entries[path] ?? []);
  const entries = $derived(visibleEntries(loaded));
  const loading = $derived(treeStore.loading.includes(path));

  const creating = $derived(
    selection.editing?.kind === 'create' && selection.editing.parent === path ? selection.editing : null,
  );

  const current = $derived(documentStore.meta?.path ?? null);

  let list: HTMLElement | null = $state(null);

  $effect(() => {
    if (depth !== 0) return;
    registerExplorerFocus(() => focusItem(stops()[0]));
    return () => registerExplorerFocus(null);
  });

  /** NOTE: 新しい項目の要素は読み直しが終わるまで無いため、一覧が変わるたびに探し直す。 */
  $effect(() => {
    if (depth !== 0) return;
    const target = selection.refocus;
    void treeStore.entries;
    if (target === null) return;
    void (async () => {
      await tick();
      const item = stops().find((element) => element.dataset['mxPath'] === target);
      if (item === undefined) return;
      selection.refocus = null;
      focusItem(item);
      item.scrollIntoView({ block: 'nearest' });
    })();
  });

  function stops(): HTMLElement[] {
    return [...(list?.querySelectorAll<HTMLElement>('.mx-tree__item') ?? [])];
  }

  function focusItem(item: HTMLElement | undefined): void {
    if (!item) return;
    treeStore.focusPath = item.dataset['mxPath'] ?? null;
    item.focus();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement) return;

    const buttons = stops();
    const currentIndex = buttons.indexOf(document.activeElement as HTMLElement);
    if (currentIndex < 0) return;

    const focused = buttons[currentIndex];
    if (focused === undefined) return;
    const entryPath = focused.dataset['mxPath'] ?? '';
    const isDir = focused.dataset['mxDir'] === 'true';
    const isExpanded = treeStore.expanded.includes(entryPath);

    const moveTo = (target: string): void => focusItem(buttons.find((item) => item.dataset['mxPath'] === target));
    if (handleTreeKey(event, focused, entryPath, moveTo)) {
      event.preventDefault();
      return;
    }

    if (event.key === 'ArrowRight' && isDir && !isExpanded) {
      void toggleDir(entryPath);
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowLeft' && isDir && isExpanded) {
      void toggleDir(entryPath);
      event.preventDefault();
      return;
    }

    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? currentIndex + 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? currentIndex - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : -1;
    if (next < 0 || next >= buttons.length) return;

    const target = buttons[next];
    focusItem(target);
    const targetPath = target?.dataset['mxPath'];
    if (targetPath !== undefined) {
      if (event.shiftKey)
        selectRange(
          targetPath,
          buttons.map((item) => item.dataset['mxPath'] ?? ''),
        );
      else selectOnly(targetPath);
    }
    event.preventDefault();
  }

  function isStop(entry: DirEntry, index: number): boolean {
    if (treeStore.focusPath === null) return depth === 0 && index === 0;
    return treeStore.focusPath === entry.path;
  }

  function open(entry: DirEntry, event: MouseEvent): void {
    if (consumeDragClick()) return;

    treeStore.focusPath = entry.path;

    if (event.ctrlKey || event.metaKey) {
      toggleSelected(entry.path);
      return;
    }
    if (event.shiftKey && (entry.dir || selection.selected.length >= 2)) {
      selectRange(
        entry.path,
        stopsFromRoot().map((item) => item.dataset['mxPath'] ?? ''),
      );
      return;
    }

    selectOnly(entry.path);
    if (entry.dir) {
      void toggleDir(entry.path);
      return;
    }
    if (event.shiftKey) {
      void openPathInSatellite(entry.path);
      return;
    }
    if (settingsStore.values['explorer.temporaryTab']) void openPathInTemporaryTab(entry.path);
    else void openPathInNewTab(entry.path);
  }

  function keep(entry: DirEntry, event: MouseEvent): void {
    if (entry.dir || event.ctrlKey || event.metaKey || event.shiftKey) return;
    void keepTabOf(entry.path);
  }

  function stopsFromRoot(): HTMLElement[] {
    const tree = list?.closest('[role="tree"]') ?? list;
    return [...(tree?.querySelectorAll<HTMLElement>('.mx-tree__item') ?? [])];
  }

  function openMenu(entry: DirEntry, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    treeStore.focusPath = entry.path;
    selection.menu = { path: entry.path, x: event.clientX, y: event.clientY };
  }

  function scrollerOf(element: EventTarget | null): HTMLElement | null {
    return element instanceof Element ? element.closest<HTMLElement>('.mx-explorer__tree') : null;
  }

  function cancelEditing(): void {
    const editing = selection.editing;
    selection.editing = null;
    if (editing === null) return;
    selection.refocus = editing.kind === 'rename' ? editing.path : treeStore.focusPath;
  }
</script>

{#snippet createInput()}
  {#if creating !== null}
    <li role="none">
      <InlineInput
        initial=""
        dir={creating.dir}
        siblings={siblingNames(path)}
        self={null}
        {depth}
        oncommit={(name) => void commitCreate(path, creating.dir, name)}
        oncancel={cancelEditing}
      />
    </li>
  {/if}
{/snippet}

{#if loading && entries.length === 0 && creating === null}
  <p class="mx-tree__note">{t.tree.loading}</p>
{:else if depth > 0 && loaded.length === 0 && creating === null}

{:else if entries.length === 0 && creating === null}
  <p class="mx-tree__note">{loaded.length === 0 ? t.tree.empty : t.tree.noMatch}</p>
{:else}
  <!-- NOTE: `<li>` に付けると、フォーカスは中のボタンに当たるため開閉の状態が読み上げられない。 -->
  <ul
    class="mx-tree"
    role={depth === 0 ? 'tree' : 'group'}
    aria-multiselectable={depth === 0 ? true : undefined}
    bind:this={list}
    onkeydown={depth === 0 ? onKeyDown : undefined}
  >
    {@render createInput()}
    {#each entries as entry, index (entry.path)}
      {@const expanded = treeStore.expanded.includes(entry.path)}
      {@const active = !entry.dir && entry.path === current}
      {@const renaming = selection.editing?.kind === 'rename' && selection.editing.path === entry.path}
      <li role="none">
        {#if renaming}
          <InlineInput
            initial={entry.name}
            dir={entry.dir}
            siblings={siblingNames(path)}
            self={entry.name}
            {depth}
            oncommit={(name) => void commitRename(entry.path, name)}
            oncancel={cancelEditing}
          />
        {:else}
          <button
            type="button"
            role="treeitem"
            class="mx-tree__item"
            class:mx-tree__item--dim={!entry.dir && !isMarkdownPath(entry.name)}
            class:mx-tree__item--active={active}
            class:mx-tree__item--selected={selection.selected.includes(entry.path)}
            class:mx-tree__item--cut={isCut(entry.path)}
            class:mx-tree__item--drop={selection.dropTarget === entry.path}
            tabindex={isStop(entry, index) ? 0 : -1}
            aria-level={depth + 1}
            aria-expanded={entry.dir ? expanded : undefined}
            aria-selected={selection.selected.includes(entry.path)}
            aria-current={active ? 'true' : undefined}
            data-mx-path={entry.path}
            data-mx-dir={entry.dir}
            style:padding-inline-start="calc(var(--mx-space-2) + {depth * 12}px)"
            title={entry.path}
            onclick={(event) => open(entry, event)}
            ondblclick={(event) => keep(entry, event)}
            oncontextmenu={(event) => openMenu(entry, event)}
            onpointerdown={(event) => pressItem(event, entry.path, scrollerOf(event.currentTarget))}
          >
            {#if entry.dir}
              <ChevronIcon {expanded} size={12} />
            {:else}
              <span class="mx-tree__mark" aria-hidden="true"></span>
            {/if}
            <Icon name={entry.dir ? 'folder' : isMarkdownPath(entry.name) ? 'document-text' : 'document'} size={14} />
            <span class="mx-tree__name">{entry.name}</span>
          </button>
        {/if}

        {#if entry.dir && expanded}
          <FileTree dir={entry.path} depth={depth + 1} />
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .mx-tree {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .mx-tree__note {
    margin: 0;
    padding: var(--mx-space-3);
    color: var(--mx-color-fg-subtle);
  }

  .mx-tree__item {
    display: flex;
    align-items: center;
    gap: var(--mx-space-1);
    width: 100%;
    padding-block: 3px;
    padding-inline-end: var(--mx-space-2);
    border: none;
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .mx-tree__item:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-tree__item:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-tree__item:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }

  .mx-tree__item--dim {
    color: var(--mx-color-fg-subtle);
  }

  .mx-tree__item--dim:hover {
    color: var(--mx-color-fg-muted);
  }

  .mx-tree__item--active,
  .mx-tree__item--active:hover {
    box-shadow: var(--mx-current-marker);
    background: var(--mx-color-bg-inset);
    color: var(--mx-color-fg);
  }

  .mx-tree__item--selected,
  .mx-tree__item--selected:hover {
    background: color-mix(in srgb, var(--mx-color-accent) 16%, transparent);
    color: var(--mx-color-fg);
  }

  .mx-tree__item--cut {
    opacity: 0.55;
  }

  .mx-tree__item--drop,
  .mx-tree__item--drop:hover {
    outline: 1px dashed var(--mx-color-accent);
    outline-offset: -1px;
    background: color-mix(in srgb, var(--mx-color-accent) 10%, transparent);
  }

  .mx-tree__mark {
    flex: none;
    width: 12px;
  }

  .mx-tree__name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
