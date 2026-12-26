<!-- `separator` は Svelte の a11y 検査が操作できない要素と判定するため、`slider` にする。 -->
<script lang="ts">
  import { t } from '@/i18n';
  import { previewElement } from '@/lib/preview-element';
  import { SPLIT_MAX, SPLIT_MIN } from '@/platform';

  import { restoreDefaultSplit, setSplit } from './split';
  import { viewStore } from './store.svelte';

  const KEY_STEP = 0.02;

  let dragging = false;
  let pending = 0;

  const percent = $derived(Math.round(viewStore.split * 100));

  function ratioAt(clientX: number, element: HTMLElement): number {
    const editor = document.querySelector('#mx-editor');
    const preview = previewElement();
    if (!editor || !preview) return viewStore.split;

    const left = editor.getBoundingClientRect().left;
    const right = preview.getBoundingClientRect().right;
    const span = right - left - element.offsetWidth;
    if (span <= 0) return viewStore.split;

    return (clientX - left) / span;
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    dragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging) return;
    const element = event.currentTarget as HTMLElement;
    const { clientX } = event;

    if (pending !== 0) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      setSplit(ratioAt(clientX, element), false);
    });
  }

  function onPointerUp(event: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    if (pending !== 0) {
      cancelAnimationFrame(pending);
      pending = 0;
    }
    setSplit(viewStore.split);
  }

  function onKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowLeft': {
        setSplit(viewStore.split - KEY_STEP);
        break;
      }
      case 'ArrowRight': {
        setSplit(viewStore.split + KEY_STEP);
        break;
      }
      case 'Home': {
        restoreDefaultSplit();
        break;
      }
      default: {
        return;
      }
    }
    event.preventDefault();
  }
</script>

<div
  class="mx-split-divider"
  role="slider"
  tabindex="0"
  aria-orientation="vertical"
  aria-label={t.split.resize}
  aria-valuenow={percent}
  aria-valuemin={Math.round(SPLIT_MIN * 100)}
  aria-valuemax={Math.round(SPLIT_MAX * 100)}
  aria-valuetext={t.split.ratio(percent)}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
  ondblclick={restoreDefaultSplit}
  onkeydown={onKeyDown}
></div>
