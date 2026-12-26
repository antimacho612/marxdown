<!-- NOTE: ネイティブのドロップを受け取る間、WebView2 では HTML5 の drag イベントが発火しないため、ポインタで並べ替える。 -->

<script lang="ts">
  import { t } from '@/i18n';
  import CloseIcon from '@/lib/CloseIcon.svelte';
  import { splitPath } from '@/lib/path';

  import { loadHandoff } from './join-window';
  import { moveTabToSatellite } from './new-window';
  import { activateTab, closeTab, isTabDirty, moveTab, tabMeta, tabsStore, type Tab } from './tabs.svelte';

  /** 並べ替えと判断するまでの移動量（px）。 */
  const DRAG_THRESHOLD = 6;

  /** 切り離した窓を、ドロップした位置からずらす量（CSS px）。 */
  const DETACH_OFFSET_X = 48;
  const DETACH_OFFSET_Y = 12;

  let strip: HTMLElement | undefined = $state();

  let dragging = $state<number | null>(null);
  let startX = 0;
  let moved = $state(false);

  let away = false;

  /** NOTE: 並べ替えでタブがポインタの下から動くため、捕捉しないとイベントが別の要素へ移る。 */
  function grab(event: PointerEvent, tab: Tab): void {
    if (event.button !== 0) return;
    dragging = tab.id;
    startX = event.clientX;
    moved = false;
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function drag(event: PointerEvent): void {
    if (dragging === null) return;
    if (!moved && Math.abs(event.clientX - startX) < DRAG_THRESHOLD) return;
    moved = true;

    if (outside(event)) {
      away = true;
      const tab = tabsStore.tabs.find((t) => t.id === dragging);
      if (tab === undefined) return;
      const shown = { name: nameOf(tab), dirty: isTabDirty(tab) };
      void loadHandoff().then((module) => module.trackOutside(shown));
      return;
    }

    comeBack();
    moveTab(dragging, indexAt(event.clientX));
  }

  function comeBack(): void {
    if (!away) return;
    away = false;
    void loadHandoff().then((module) => module.returnToWindow());
  }

  function outside(event: PointerEvent): boolean {
    return (
      event.screenX < globalThis.screenX ||
      event.screenY < globalThis.screenY ||
      event.screenX > globalThis.screenX + globalThis.innerWidth ||
      event.screenY > globalThis.screenY + globalThis.innerHeight
    );
  }

  /** NOTE: キーボードで押したときも動作するよう、切り替えは `click` で行う。 */
  function release(event: PointerEvent): void {
    if (dragging === null) return;

    const id = dragging;
    const detach = moved && outside(event);
    stopDragging(event);

    if (!detach) {
      comeBack();
      return;
    }
    away = false;
    void detachTab(id, { x: event.screenX - DETACH_OFFSET_X, y: event.screenY - DETACH_OFFSET_Y });
  }

  function cancel(event: PointerEvent): void {
    if (dragging === null) return;
    stopDragging(event);
    comeBack();
  }

  function stopDragging(event: PointerEvent): void {
    if (event.currentTarget instanceof HTMLElement && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragging = null;
  }

  async function detachTab(id: number, position: { x: number; y: number }): Promise<void> {
    const module = await loadHandoff();
    const target = await module.dropOutside();
    if (target === null) await moveTabToSatellite(id, position);
    else await module.moveTabToWindow(id, target);
  }

  /** ドラッグの直後に届く `click` は無視する。 */
  function activate(tab: Tab): void {
    if (moved) {
      moved = false;
      return;
    }
    void activateTab(tab.id);
  }

  function indexAt(x: number): number {
    const items = [...(strip?.querySelectorAll('.mx-tab') ?? [])];
    const found = items.findIndex((item) => {
      const rect = item.getBoundingClientRect();
      return x < rect.left + rect.width / 2;
    });
    return found === -1 ? items.length - 1 : found;
  }

  let overflow = $state<'' | 'start' | 'end' | 'both'>('');

  const OVERFLOW_EPSILON = 1;

  function measureOverflow(): void {
    if (!strip) return;
    const start = strip.scrollLeft > OVERFLOW_EPSILON;
    const end = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - OVERFLOW_EPSILON;
    overflow = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
  }

  $effect(() => {
    if (!strip) return;
    const observer = new ResizeObserver(() => measureOverflow());
    observer.observe(strip);
    return () => observer.disconnect();
  });

  $effect(() => {
    const count = tabsStore.tabs.length;
    const active = tabsStore.activeId;
    if (count === 0 || active === null) return;
    strip?.querySelector('.mx-tab--active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    measureOverflow();
  });

  function nameOf(tab: Tab): string {
    const path = tabMeta(tab).path;
    return path === null ? t.titlebar.untitled : splitPath(path).name;
  }

  let menuOpen = $state(false);

  /** NOTE: 閉じるときに `null` へ戻すと、`{#if}` の破棄より先に props が読み直されて例外になる。 */
  let menuTarget = $state<{ tabId: number; name: string; x: number; y: number } | null>(null);

  let menuOpener: HTMLElement | null = null;

  function openMenu(event: MouseEvent, tab: Tab): void {
    event.preventDefault();
    menuOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    menuTarget = { tabId: tab.id, name: nameOf(tab), x: event.clientX, y: event.clientY };
    menuOpen = true;
  }

  function closeMenu(refocus = true): void {
    menuOpen = false;
    if (refocus) menuOpener?.focus();
    menuOpener = null;
  }

  async function loadTabMenu() {
    const module = await import('./lazy/TabMenu.svelte');
    await module.ready;
    return module;
  }
</script>

<div
  class="mx-tabs"
  role="tablist"
  aria-label={t.tab.list}
  data-mx-overflow={overflow || undefined}
  bind:this={strip}
  onscroll={measureOverflow}
>
  {#each tabsStore.tabs as tab (tab.id)}
    {@const name = nameOf(tab)}
    {@const active = tab.id === tabsStore.activeId}
    <div
      class="mx-tab"
      class:mx-tab--active={active}
      class:mx-tab--temporary={tab.temporary}
      class:mx-tab--dragging={dragging === tab.id && moved}
    >
      <button
        type="button"
        class="mx-tab__label"
        role="tab"
        aria-selected={active}
        title={tabMeta(tab).path ?? name}
        onclick={() => activate(tab)}
        ondblclick={() => (tab.temporary = false)}
        oncontextmenu={(event) => openMenu(event, tab)}
        onpointerdown={(event) => grab(event, tab)}
        onpointermove={drag}
        onpointerup={release}
        onpointercancel={cancel}
      >
        <span class="mx-tab__name">{name}</span>
        {#if isTabDirty(tab)}
          <span class="mx-tab__dirty" aria-label={t.save.dirtyLabel}>●</span>
        {/if}
      </button>
      <button
        type="button"
        class="mx-tab__close"
        title={t.tab.close(name)}
        aria-label={t.tab.close(name)}
        onclick={() => void closeTab(tab.id)}
      >
        <CloseIcon />
      </button>
    </div>
  {/each}
</div>

{#if menuOpen && menuTarget}
  {@const target = menuTarget}
  {#await loadTabMenu() then { default: TabMenu }}
    <TabMenu tabId={target.tabId} name={target.name} x={target.x} y={target.y} onclose={closeMenu} />
  {/await}
{/if}

<style>
  .mx-tabs {
    display: flex;
    align-self: stretch;
    align-items: stretch;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    &[data-mx-overflow='end'] {
      mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
    }

    &[data-mx-overflow='start'] {
      mask-image: linear-gradient(to left, #000 calc(100% - 24px), transparent);
    }

    &[data-mx-overflow='both'] {
      mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent);
    }
  }

  .mx-tab {
    display: flex;
    align-items: stretch;
    max-width: 14rem;
    border-right: 1px solid var(--mx-color-border-subtle);
    color: var(--mx-color-fg-muted);

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }
  }

  .mx-tab--active,
  .mx-tab--active:hover {
    background: var(--mx-color-bg);
    box-shadow: var(--mx-current-marker-block);
    color: var(--mx-color-fg);
  }

  .mx-tab__label {
    display: flex;
    touch-action: none;
    align-items: center;
    gap: var(--mx-space-1);
    /* NOTE: ファイル名の幅は小数になるため、整数に切り上げる。切り上げないと後ろの × が横に半端な位置へずれ、かすれて見える。 */
    width: calc-size(fit-content, round(up, size, 1px));
    min-width: 0;
    padding: 0 var(--mx-space-1) 0 var(--mx-space-2);
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .mx-tab__name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .mx-tab--temporary .mx-tab__name {
    font-style: italic;
  }

  .mx-tab--dragging {
    opacity: 0.6;
  }

  .mx-tab__dirty {
    color: var(--mx-color-fg-muted);
    font-size: var(--mx-font-size-ui-xs);
    line-height: 1;
  }

  /* NOTE: × を整数の座標に置くため、ボタンの高さを偶数にする。 */
  .mx-tab__close {
    margin-block: 1px 2px;
    display: flex;
    align-items: center;
    align-self: stretch;
    padding-inline: var(--mx-space-1);
    border: 0;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-subtle);
    font: inherit;
    cursor: pointer;

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }

    &:active {
      background: var(--mx-color-bg-inset);
    }
  }

  .mx-tab__label:focus-visible,
  .mx-tab__close:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }
</style>
