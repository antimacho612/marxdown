<script lang="ts">
  import type { Snippet } from 'svelte';

  import { viewStore } from '@/features/view';
  import { t } from '@/i18n';

  import { PANE_WIDTH_DEFAULT, PANE_WIDTH_MAX, PANE_WIDTH_MIN, setLeftPaneWidth } from './panes';

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const KEY_STEP = 16;

  const width = $derived(viewStore.panes.left.width);

  let dragFrom: { x: number; width: number } | null = null;
  let pending = 0;

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    dragFrom = { x: event.clientX, width };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onPointerMove(event: PointerEvent): void {
    const from = dragFrom;
    if (!from) return;

    const next = from.width + (event.clientX - from.x);
    if (pending !== 0) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      setLeftPaneWidth(next, false);
    });
  }

  function onPointerUp(event: PointerEvent): void {
    if (!dragFrom) return;
    dragFrom = null;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    if (pending !== 0) {
      cancelAnimationFrame(pending);
      pending = 0;
    }
    setLeftPaneWidth(width);
  }

  function onKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowLeft': {
        setLeftPaneWidth(width - KEY_STEP);
        break;
      }
      case 'ArrowRight': {
        setLeftPaneWidth(width + KEY_STEP);
        break;
      }
      case 'Home': {
        setLeftPaneWidth(PANE_WIDTH_DEFAULT);
        break;
      }
      default: {
        return;
      }
    }
    event.preventDefault();
  }
</script>

<aside class="mx-leftpane" style:width="{width}px">
  <!-- `separator` は Svelte の a11y 検査が操作できない要素と判定するため、`slider` にする。 -->
  <div
    class="mx-leftpane__resizer"
    role="slider"
    tabindex="0"
    aria-orientation="vertical"
    aria-label={t.pane.resizeLeft}
    aria-valuenow={width}
    aria-valuemin={PANE_WIDTH_MIN}
    aria-valuemax={PANE_WIDTH_MAX}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    ondblclick={() => setLeftPaneWidth(PANE_WIDTH_DEFAULT)}
    onkeydown={onKeyDown}
  ></div>

  {@render children()}
</aside>

<style>
  /* NOTE: `width` を遷移させると、本文全体の再レイアウトが毎フレーム発生する。 */
  .mx-leftpane {
    grid-area: leftpane;
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-right: 1px solid var(--mx-color-border-subtle);
    background: var(--mx-color-bg-subtle);
    font-size: var(--mx-font-size-ui);
  }

  .mx-leftpane__resizer {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    width: 5px;
    cursor: col-resize;
    touch-action: none;
    user-select: none;
  }

  .mx-leftpane__resizer:hover,
  .mx-leftpane__resizer:focus-visible {
    outline: none;
    background: var(--mx-color-accent);
  }
</style>
