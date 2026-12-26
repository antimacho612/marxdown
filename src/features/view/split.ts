import { getPlatform, SPLIT_DEFAULT, SPLIT_MAX, SPLIT_MIN, type Bootstrap } from '@/platform';

import { viewStore } from './store.svelte';

/** NOTE: `<flex>` には `calc()` を使えないため、単位を含む値を設定する。 */
const EDITOR_VARIABLE = '--mx-split-editor';
const PREVIEW_VARIABLE = '--mx-split-preview';

/** 永続化を待つ時間。`panes.ts` と揃えてある。 */
const PERSIST_DEBOUNCE_MS = 400;

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function initSplit(bootstrap: Bootstrap | null): void {
  applySplit(clampSplit(bootstrap?.split ?? SPLIT_DEFAULT));
}

export function setSplit(split: number, persist = true): number {
  const next = clampSplit(split);
  applySplit(next);
  if (persist) schedulePersist();
  return next;
}

export function resetSplit(): void {
  setSplit(SPLIT_DEFAULT);
}

export function clampSplit(split: number): number {
  if (!Number.isFinite(split)) return SPLIT_DEFAULT;
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, split));
}

function applySplit(split: number): void {
  viewStore.split = split;
  const style = document.documentElement.style;
  style.setProperty(EDITOR_VARIABLE, `${split}fr`);
  style.setProperty(PREVIEW_VARIABLE, `${1 - split}fr`);
}

function schedulePersist(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void getPlatform().settings.setSplit(viewStore.split);
  }, PERSIST_DEBOUNCE_MS);
}

export function resetSplitState(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = null;
  applySplit(SPLIT_DEFAULT);
}
