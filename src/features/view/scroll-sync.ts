import { previewElement } from '@/lib/preview-element';

import { anchorsOf, lineForTop, topForLine } from './scroll-anchors';
import { viewStore } from './store.svelte';

/** 行番号は 1 始まりで端数を含む（`3.5` は 3 行目の高さの半分まで隠れた状態を表す）。 */
export interface EditorScrollPort {
  topLine(): number;
  scrollToLine(line: number): void;
  revealLine(line: number, options?: { focus?: boolean }): void;
  onScroll(listener: () => void): () => void;
}

/** Windows のホイールの慣性スクロールが止まるまでの実測値に合わせる。 */
const SUPPRESS_MS = 120;

type Side = 'editor' | 'preview';

/** Split で、エディターとプレビューのスクロール位置を合わせる。 */
export class ScrollSync {
  #port: EditorScrollPort | null = null;
  #active: { preview: HTMLElement; dispose: () => void } | null = null;
  /** NOTE: 片方を動かすと相手の `scroll` が発火して循環するため、主導する側を記録する。 */
  #lead: { side: Side; until: number } | null = null;

  get isActive(): boolean {
    return this.#active !== null;
  }

  attachEditor(port: EditorScrollPort | null): void {
    this.#port = port;
    if (port === null) this.stop();
  }

  start(): void {
    if (this.#active) return;

    const port = this.#port;
    const preview = previewElement();
    if (!port || !preview) return;

    const offEditorScroll = port.onScroll(() => {
      if (this.#take('editor')) syncPreviewToEditor(port, preview);
    });
    const onPreviewScroll = (): void => {
      if (this.#take('preview')) syncEditorToPreview(port, preview);
    };
    const onPreviewDoubleClick = (event: MouseEvent): void => {
      const line = lineAtEvent(event);
      if (line !== null) this.jumpToEditorLine(line);
    };

    preview.addEventListener('scroll', onPreviewScroll, { passive: true });
    preview.addEventListener('dblclick', onPreviewDoubleClick);

    this.#active = {
      preview,
      dispose: () => {
        offEditorScroll();
        preview.removeEventListener('scroll', onPreviewScroll);
        preview.removeEventListener('dblclick', onPreviewDoubleClick);
      },
    };
  }

  stop(): void {
    this.#active?.dispose();
    this.#active = null;
    this.#lead = null;
  }

  /** 再描画による `scroll` で主導権がプレビューへ移らないようにする。 */
  takeEditorLead(): void {
    this.#leadBy('editor');
  }

  jumpToEditorLine(line: number, options: { focus?: boolean } = {}): void {
    if (!this.#port) return;
    this.#leadBy('editor');
    this.#port.revealLine(line, { focus: options.focus !== false });
  }

  jumpToPreviewLine(line: number): void {
    const preview = this.#active?.preview;
    if (!preview) return;

    const top = topForLine(anchorsOf(preview), line);
    if (top === null) return;

    this.#leadBy('preview');
    preview.scrollTop = top;
  }

  #take(side: Side): boolean {
    if (!viewStore.scrollSync) return false;
    const lead = this.#lead;
    if (lead !== null && lead.side !== side && performance.now() < lead.until) return false;
    this.#leadBy(side);
    return true;
  }

  #leadBy(side: Side): void {
    this.#lead = { side, until: performance.now() + SUPPRESS_MS };
  }
}

export const scrollSync = new ScrollSync();

function syncPreviewToEditor(port: EditorScrollPort, preview: HTMLElement): void {
  const top = topForLine(anchorsOf(preview), port.topLine());
  if (top !== null) preview.scrollTop = top;
}

function syncEditorToPreview(port: EditorScrollPort, preview: HTMLElement): void {
  const line = lineForTop(anchorsOf(preview), preview.scrollTop);
  if (line !== null) port.scrollToLine(line);
}

function lineAtEvent(event: MouseEvent): number | null {
  const target = event.target;
  if (!(target instanceof Element)) return null;

  const element = target.closest<HTMLElement>('[data-line]');
  if (!element) return null;

  const line = Number(element.dataset['line']);
  return Number.isFinite(line) ? line + 1 : null;
}
