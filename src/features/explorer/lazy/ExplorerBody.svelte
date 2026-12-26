<script module lang="ts">
  import { loadExplorerMessages } from '@/i18n/explorer';

  export const ready = loadExplorerMessages();
</script>

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  import { dirOf } from '@/lib/path';
  import { getPlatform } from '@/platform';

  import { explorerCreate, treeDrop } from '../show-explorer';
  import { refreshDirs, treeStore } from '../tree.svelte';
  import { importDropped, startCreate } from './actions';
  import ExplorerMenu from './ExplorerMenu.svelte';
  import ExplorerToolbar from './ExplorerToolbar.svelte';
  import FileTree from './FileTree.svelte';
  import { selection } from './selection.svelte';

  let scroller: HTMLElement | null = $state(null);

  /** NOTE: effect の後始末で解除すると、枝を開くたびに全解除と再登録が起きるため、解除は `onDestroy` で行う。 */
  $effect(() => {
    const root = treeStore.root;
    void getPlatform()
      .explorer.watchTree(root === null ? [] : [root, ...treeStore.expanded])
      .catch(() => {});
  });

  onMount(() => {
    const stopWatching = getPlatform().explorer.onDirChanged((dir) => void refreshDirs([dir]));
    const stopCreate = explorerCreate.attach((kind) => void startCreate(kind === 'folder'));
    treeDrop.handler = { over: dragOver, drop, leave: () => (selection.dropTarget = null) };
    return () => {
      stopWatching();
      stopCreate();
      treeDrop.handler = null;
      selection.dropTarget = null;
    };
  });

  onDestroy(() => {
    void getPlatform()
      .explorer.watchTree([])
      .catch(() => {});
  });

  function folderAt(x: number, y: number): string | null {
    const root = treeStore.root;
    const element = document.elementFromPoint(x, y);
    if (root === null || !(element instanceof Element) || scroller === null || !scroller.contains(element)) return null;
    const item = element.closest<HTMLElement>('.mx-tree__item[data-mx-path]');
    const path = item?.dataset['mxPath'];
    if (path === undefined) return root;
    return item?.dataset['mxDir'] === 'true' ? path : dirOf(path);
  }

  function dragOver(x: number, y: number): boolean {
    selection.dropTarget = folderAt(x, y);
    return selection.dropTarget !== null;
  }

  function drop(paths: string[], x: number, y: number): boolean {
    const dest = folderAt(x, y);
    selection.dropTarget = null;
    if (dest === null) return false;
    void importDropped(paths, dest);
    return true;
  }

  function openBlankMenu(event: MouseEvent): void {
    event.preventDefault();
    selection.menu = { path: null, x: event.clientX, y: event.clientY };
  }

  function clearOnBlank(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('.mx-tree__item, input') !== null) return;
    selection.selected = [];
  }

  function closeMenu(refocus = true): void {
    selection.menu = null;
    if (refocus) selection.refocus = treeStore.focusPath;
  }
</script>

<ExplorerToolbar />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="mx-explorer__tree"
  class:mx-explorer__tree--drop={selection.dropTarget !== null && selection.dropTarget === treeStore.root}
  bind:this={scroller}
  oncontextmenu={openBlankMenu}
  onclick={clearOnBlank}
>
  <FileTree />
</div>

{#if selection.menu !== null}
  <ExplorerMenu path={selection.menu.path} x={selection.menu.x} y={selection.menu.y} onclose={closeMenu} />
{/if}

<style>
  .mx-explorer__tree {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .mx-explorer__tree--drop {
    outline: 1px dashed var(--mx-color-accent);
    outline-offset: -2px;
    background: color-mix(in srgb, var(--mx-color-accent) 6%, transparent);
  }
</style>
