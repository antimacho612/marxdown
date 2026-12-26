import { viewStore } from './store.svelte';

const PREVIEW_SELECTOR = '#mx-preview';

/** 行番号は 1 始まりで端数を含む（`3.5` は 3 行目の高さの半分まで隠れた状態を表す）。 */
export interface EditorScrollPort {
  topLine(): number;
  scrollToLine(line: number): void;
  revealLine(line: number, options?: { focus?: boolean }): void;
  onScroll(listener: () => void): () => void;
}

/** Windows のホイールの慣性スクロールが止まるまでの実測値に合わせる。 */
const SUPPRESS_MS = 120;

interface Anchor {
  line: number;
  top: number;
}

interface Sync {
  preview: HTMLElement;
  dispose: () => void;
}

let active: Sync | null = null;

let port: EditorScrollPort | null = null;

export function attachEditorScrollPort(next: EditorScrollPort | null): void {
  port = next;
  if (next === null) stopScrollSync();
}

/** NOTE: 片方を動かすと相手の `scroll` が発火して循環するため、主導する側を記録する。 */
let leader: 'editor' | 'preview' | null = null;
let leaderUntil = 0;

/** 再描画による `scroll` で主導権がプレビューへ移らないようにする。 */
export function takeEditorLead(): void {
  leader = 'editor';
  leaderUntil = performance.now() + SUPPRESS_MS;
}

export function startScrollSync(): void {
  if (active) return;

  const target = port;
  const preview = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  if (!target || !preview) return;

  const offEditorScroll = target.onScroll(() => {
    if (!take('editor')) return;
    syncPreviewToEditor(target, preview);
  });

  const onPreviewScroll = (): void => {
    if (!take('preview')) return;
    syncEditorToPreview(target, preview);
  };

  const onPreviewDoubleClick = (event: MouseEvent): void => {
    const line = lineAtEvent(event);
    if (line === null) return;
    jumpToEditorLine(line);
  };

  preview.addEventListener('scroll', onPreviewScroll, { passive: true });
  preview.addEventListener('dblclick', onPreviewDoubleClick);

  active = {
    preview,
    dispose: () => {
      offEditorScroll();
      preview.removeEventListener('scroll', onPreviewScroll);
      preview.removeEventListener('dblclick', onPreviewDoubleClick);
    },
  };
}

export function stopScrollSync(): void {
  active?.dispose();
  active = null;
  leader = null;
  leaderUntil = 0;
}

function take(side: 'editor' | 'preview'): boolean {
  if (!viewStore.scrollSync) return false;

  const now = performance.now();
  if (leader !== null && leader !== side && now < leaderUntil) return false;

  leader = side;
  leaderUntil = now + SUPPRESS_MS;
  return true;
}

/** NOTE: 段階的描画で本文が追加されるため、事前に構築しない。 */
function anchorsOf(preview: HTMLElement): Anchor[] {
  const anchors: Anchor[] = [];
  const base = preview.getBoundingClientRect().top - preview.scrollTop;

  for (const element of preview.querySelectorAll<HTMLElement>('[data-line]')) {
    const line = Number(element.dataset['line']);
    if (!Number.isFinite(line)) continue;
    const top = element.getBoundingClientRect().top - base;
    // `token.map` は 0 始まり、エディターは 1 始まりである。
    anchors.push({ line: line + 1, top });
  }

  return anchors;
}

/** アンカーが無ければ `null` を返す。 */
function topForLine(anchors: Anchor[], line: number): number | null {
  if (anchors.length === 0) return null;

  const first = anchors[0];
  if (!first || line <= first.line) return 0;

  for (let i = 1; i < anchors.length; i++) {
    const next = anchors[i];
    const previous = anchors[i - 1];
    if (!next || !previous) continue;
    if (line >= next.line) continue;

    const span = next.line - previous.line;
    if (span <= 0) return previous.top;
    return previous.top + ((next.top - previous.top) * (line - previous.line)) / span;
  }

  return anchors.at(-1)?.top ?? null;
}

function lineForTop(anchors: Anchor[], top: number): number | null {
  if (anchors.length === 0) return null;

  const first = anchors[0];
  if (!first || top <= first.top) return first?.line ?? null;

  for (let i = 1; i < anchors.length; i++) {
    const next = anchors[i];
    const previous = anchors[i - 1];
    if (!next || !previous) continue;
    if (top >= next.top) continue;

    const span = next.top - previous.top;
    if (span <= 0) return previous.line;
    return previous.line + ((next.line - previous.line) * (top - previous.top)) / span;
  }

  return anchors.at(-1)?.line ?? null;
}

function syncPreviewToEditor(port: EditorScrollPort, preview: HTMLElement): void {
  const top = topForLine(anchorsOf(preview), port.topLine());
  if (top === null) return;
  preview.scrollTop = top;
}

function syncEditorToPreview(port: EditorScrollPort, preview: HTMLElement): void {
  const line = lineForTop(anchorsOf(preview), preview.scrollTop);
  if (line === null) return;
  port.scrollToLine(line);
}

function lineAtEvent(event: MouseEvent): number | null {
  const target = event.target;
  if (!(target instanceof Element)) return null;

  const element = target.closest<HTMLElement>('[data-line]');
  if (!element) return null;

  const line = Number(element.dataset['line']);
  return Number.isFinite(line) ? line + 1 : null;
}

export function jumpToEditorLine(line: number, options: { focus?: boolean } = {}): void {
  if (!port) return;

  takeEditorLead();

  port.revealLine(line, { focus: options.focus !== false });
}

export function jumpToPreviewLine(line: number): void {
  const preview = active?.preview;
  if (!preview) return;

  const top = topForLine(anchorsOf(preview), line);
  if (top === null) return;

  leader = 'preview';
  leaderUntil = performance.now() + SUPPRESS_MS;
  preview.scrollTop = top;
}

export function isScrollSyncActive(): boolean {
  return active !== null;
}

export const internals = { anchorsOf, lineForTop, topForLine };
