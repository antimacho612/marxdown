<!-- 見出しが多い文書で DOM を増やさないよう、入れ子にせず `aria-level` で階層を伝える。 -->
<script lang="ts">
  import { untrack } from 'svelte';

  import { documentStore, refreshOutlineOnOpen } from '@/features/document';
  import { settingsStore } from '@/features/settings';
  import { viewStore } from '@/features/view';
  import { t } from '@/i18n';
  import ChevronIcon from '@/lib/ChevronIcon.svelte';
  import { registerOutlineRefresher, setOutlineOnScreen } from '@/lib/refresh';
  import type { OutlineItem } from '@/markdown/plugins/line-map';

  import { followHeadings, headingAtLine } from './follow';
  import { jumpToHeading } from './jump';
  import { registerOutlineFocus } from './show';

  interface Row {
    item: OutlineItem;
    index: number;
    depth: number;
  }

  const PREVIEW_SELECTOR = '#mx-preview';

  const AUTO_COLLAPSE_MAX = 2;

  const items = $derived(documentStore.outline);
  const depths = $derived(toDepths(items));

  /** `depths` は最も浅い見出しを 0 とする相対値のため、設定とは `item.level` で比較する。 */
  const maxDepth = $derived(settingsStore.values['outline.maxDepth']);

  const rows = $derived(
    items
      .map((item, index): Row => ({ item, index, depth: depths[index] ?? 0 }))
      .filter((row) => row.item.level <= maxDepth),
  );

  /** NOTE: 非表示の要素では交差が発生しないため、Edit ではカーソル行から求める。 */
  const followsCursor = $derived(viewStore.mode === 'edit');

  let activeIndex = $state(-1);

  /** `null` は自動の判断に従うことを表す。 */
  let manualExpanded = $state<boolean | null>(null);

  const expanded = $derived(manualExpanded ?? rows.length > AUTO_COLLAPSE_MAX);

  let list: HTMLElement | null = $state(null);
  let section: HTMLElement | null = $state(null);

  let seenPath: string | null = null;

  let tabStop = $state<number | null>(null);

  function onFocusIn(event: FocusEvent): void {
    const buttons = [...(list?.querySelectorAll<HTMLElement>('button') ?? [])];
    const index = buttons.indexOf(event.target as HTMLElement);
    if (index >= 0) tabStop = index;
  }

  $effect(() => {
    const path = documentStore.meta?.path ?? null;
    if (path === seenPath) return;
    seenPath = path;
    manualExpanded = null;
    tabStop = null;
  });

  $effect(() => {
    const total = items.length;
    if (followsCursor) return;

    activeIndex = -1;
    const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
    if (!container || total === 0) return;

    const follower = followHeadings(container, (index) => {
      activeIndex = index;
    });

    registerOutlineRefresher(follower.refresh);

    return () => {
      registerOutlineRefresher(null);
      follower.stop();
    };
  });

  $effect(() => {
    if (!followsCursor) return;
    // カーソルは 1 始まり、`OutlineItem.line` は 0 始まりである。
    const line = documentStore.cursor?.line ?? 1;
    activeIndex = headingAtLine(items, line);
  });

  $effect(() => {
    setOutlineOnScreen(true);
    // NOTE: `viewStore.mode` を追跡すると、モードを切り替えるたびにパースが実行される。
    untrack(() => void refreshOutlineOnOpen());
    return () => setOutlineOnScreen(false);
  });

  $effect(() => {
    registerOutlineFocus(() => {
      const target = list?.querySelector<HTMLElement>('[aria-current="true"]') ?? list?.querySelector('button');
      if (target) target.focus();
      else section?.focus();
    });
    return () => registerOutlineFocus(null);
  });

  /** `rows` は文書順のため、`activeIndex` 以前の最後の行が祖先にあたる。 */
  const highlightIndex = $derived(nearestVisibleIndex(rows, activeIndex));

  const stopAt = $derived(
    rows.length === 0
      ? 0
      : Math.min(
          tabStop ??
            Math.max(
              rows.findIndex((row) => row.index === highlightIndex),
              0,
            ),
          rows.length - 1,
        ),
  );

  function nearestVisibleIndex(list: Row[], active: number): number {
    if (active < 0) return -1;
    let found = -1;
    for (const row of list) {
      if (row.index > active) break;
      found = row.index;
    }
    return found;
  }

  $effect(() => {
    if (highlightIndex < 0 || !expanded) return;
    const position = rows.findIndex((row) => row.index === highlightIndex);
    list?.querySelectorAll('button')[position]?.scrollIntoView({ block: 'nearest' });
  });

  function toDepths(list: OutlineItem[]): number[] {
    if (list.length === 0) return [];
    let min = 6;
    for (const item of list) min = Math.min(min, item.level);
    return list.map((item) => Math.min(item.level - min, 5));
  }

  function onKeyDown(event: KeyboardEvent): void {
    const buttons = [...(list?.querySelectorAll<HTMLElement>('button') ?? [])];
    const current = buttons.indexOf(document.activeElement as HTMLElement);
    if (current < 0) return;

    const next =
      event.key === 'ArrowDown'
        ? current + 1
        : event.key === 'ArrowUp'
          ? current - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : -1;
    if (next < 0 || next >= buttons.length) return;

    buttons[next]?.focus();
    event.preventDefault();
  }
</script>

<section class="mx-outline" bind:this={section} tabindex="-1" aria-label={t.outline.title}>
  <div class="mx-outline__head">
    {#if items.length === 0}
      <span class="mx-outline__title">{t.outline.title}</span>
    {:else}
      <button
        type="button"
        class="mx-outline__toggle"
        aria-expanded={expanded}
        title={expanded ? t.outline.collapse : t.outline.expand}
        onclick={() => (manualExpanded = !expanded)}
      >
        <ChevronIcon {expanded} />
        <span class="mx-outline__title">{t.outline.title}</span>
        <span class="mx-outline__count">{rows.length}</span>
      </button>
    {/if}
  </div>

  {#if items.length === 0}
    <p class="mx-outline__empty">
      {t.outline.empty}
      <span class="mx-outline__hint">{t.outline.emptyHint}</span>
    </p>
  {:else if expanded && rows.length === 0}
    <p class="mx-outline__empty">{t.outline.filtered}</p>
  {:else if expanded}
    <div
      class="mx-outline__list"
      bind:this={list}
      role="tree"
      tabindex="-1"
      onkeydown={onKeyDown}
      onfocusin={onFocusIn}
    >
      {#each rows as row, position (`${row.item.line}:${row.item.slug}`)}
        <button
          type="button"
          role="treeitem"
          tabindex={position === stopAt ? 0 : -1}
          aria-level={row.depth + 1}
          aria-selected={row.index === highlightIndex}
          aria-current={row.index === highlightIndex ? 'true' : undefined}
          style:padding-inline-start="calc(var(--mx-space-2) + {row.depth * 12}px)"
          title={row.item.text}
          onclick={() => jumpToHeading(row.item)}
        >
          {row.item.text}
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  .mx-outline {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1;
  }

  .mx-outline:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }

  .mx-outline__head {
    display: flex;
    flex: none;
    align-items: center;
    height: 28px;
    border-bottom: 1px solid var(--mx-color-border-subtle);
  }

  .mx-outline__toggle {
    display: flex;
    align-items: center;
    gap: var(--mx-space-1);
    width: 100%;
    height: 100%;
    padding-inline: var(--mx-space-2);
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .mx-outline__toggle:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-outline__toggle:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-outline__toggle:hover .mx-outline__count {
    color: var(--mx-color-fg-muted);
  }

  .mx-outline__toggle:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }

  .mx-outline__title {
    padding-inline-start: var(--mx-space-2);
    color: var(--mx-color-fg-muted);
    font-size: var(--mx-font-size-ui-sm);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .mx-outline__toggle .mx-outline__title {
    padding-inline-start: 0;
  }

  .mx-outline__count {
    margin-inline-start: auto;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    font-variant-numeric: tabular-nums;
  }

  .mx-outline__empty {
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-1);
    margin: 0;
    padding: var(--mx-space-4) var(--mx-space-3);
    color: var(--mx-color-fg-muted);
  }

  .mx-outline__hint {
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
  }

  .mx-outline__list {
    flex: 1;
    min-height: 0;
    padding-block: var(--mx-space-1);
    overflow-y: auto;
  }

  .mx-outline__list button {
    display: block;
    width: 100%;
    padding-block: 3px;
    padding-inline-end: var(--mx-space-2);
    border: none;
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    text-align: start;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;

    /*
     * 長いリストの描画を省く。
     * `contain-intrinsic-size` が無いと、スクロールバーの長さが変わる。
     */
    content-visibility: auto;
    contain-intrinsic-size: auto 19px;
  }

  .mx-outline__list button:hover {
    background: var(--mx-color-bg-hover);
    color: var(--mx-color-fg);
  }

  .mx-outline__list button:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-outline__list button:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }

  .mx-outline__list button[aria-current='true'] {
    box-shadow: var(--mx-current-marker);
    background: var(--mx-color-bg-inset);
    color: var(--mx-color-fg);
  }
</style>
