<script module lang="ts">
  import { loadExplorerMessages } from '@/i18n/explorer';

  export const ready = loadExplorerMessages();
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';

  import { isSatellite } from '@/features/view';
  import { t } from '@/i18n';
  import { tExplorer } from '@/i18n/explorer';
  import { MAIN_WINDOW } from '@/platform';

  import { moveTabToSatellite } from '../new-window';
  import type { TabMenuProps } from '../tab-menu-props';
  import { workspace } from '../workspace.svelte';
  import { moveTabToWindow } from './handoff';
  import { keepTab } from './temporary-tab.svelte';

  const { tabId, name, x, y, onclose }: TabMenuProps = $props();

  const EDGE_MARGIN = 8;

  let panel: HTMLElement;

  let placed = $state<{ left: number; top: number } | null>(null);

  const items = [
    ...(workspace.tabs.find((tab) => tab.id === tabId)?.temporary
      ? [{ id: 'keep', label: tExplorer.keepTab, run: () => keepTab(tabId) }]
      : []),
    ...(isSatellite()
      ? [{ id: 'to-main', label: t.menu.moveToMainWindow, run: () => void moveTabToWindow(tabId, MAIN_WINDOW) }]
      : []),
    { id: 'new-window', label: t.menu.moveToNewWindow, run: () => void moveTabToSatellite(tabId) },
    { id: 'close', label: t.tab.closeCurrent, run: () => void workspace.close(tabId) },
  ];

  function buttons(): HTMLButtonElement[] {
    return [...panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  }

  function move(step: number): void {
    const list = buttons();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = (index + step + list.length) % list.length;
    list[next]?.focus();
  }

  function focusEdge(last: boolean): void {
    const list = buttons();
    (last ? list.at(-1) : list[0])?.focus();
  }

  onMount(async () => {
    const box = panel.getBoundingClientRect();
    placed = {
      left: Math.max(EDGE_MARGIN, Math.min(x, globalThis.innerWidth - box.width - EDGE_MARGIN)),
      top: Math.max(EDGE_MARGIN, Math.min(y, globalThis.innerHeight - box.height - EDGE_MARGIN)),
    };
    await tick();
    focusEdge(false);
  });

  function activate(run: () => void): void {
    onclose(false);
    run();
  }

  function onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape': {
        event.stopPropagation();
        onclose();
        break;
      }
      case 'ArrowDown': {
        move(1);
        break;
      }
      case 'ArrowUp': {
        move(-1);
        break;
      }
      case 'Home': {
        focusEdge(false);
        break;
      }
      case 'End': {
        focusEdge(true);
        break;
      }
      default: {
        return;
      }
    }
    event.preventDefault();
  }

  function onOutside(event: PointerEvent): void {
    if (event.target instanceof Node && panel.contains(event.target)) return;
    onclose(false);
  }
</script>

<svelte:window onpointerdown={onOutside} onresize={() => onclose(false)} />

<!-- NOTE: 無いと、メニューの余白をドラッグしたときにウィンドウが動く。 -->
<div
  class="mx-tabmenu"
  role="menu"
  aria-label={t.tab.menu(name)}
  tabindex="-1"
  data-tauri-drag-region="false"
  style:left="{placed?.left ?? x}px"
  style:top="{placed?.top ?? y}px"
  style:visibility={placed ? 'visible' : 'hidden'}
  bind:this={panel}
  onkeydown={onKeydown}
>
  {#each items as item (item.id)}
    <button type="button" class="mx-tabmenu__item" role="menuitem" onclick={() => activate(item.run)}>
      {item.label}
    </button>
  {/each}
</div>

<style>
  .mx-tabmenu {
    position: fixed;
    z-index: 40;
    min-width: 12rem;
    padding: var(--mx-space-1) 0;
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius);
    background: var(--mx-color-bg-subtle);
    box-shadow: var(--mx-shadow-1);
    font-size: var(--mx-font-size-ui);
  }

  .mx-tabmenu:focus {
    outline: none;
  }

  .mx-tabmenu__item {
    display: block;
    width: 100%;
    padding: var(--mx-space-1) var(--mx-space-3);
    border: none;
    background: none;
    color: var(--mx-color-fg);
    font: inherit;
    text-align: start;
    white-space: nowrap;
    cursor: default;
  }

  .mx-tabmenu__item:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-tabmenu__item:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }
</style>
