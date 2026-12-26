/** 循環を避けるため `save.ts` と分ける。 */
import { getPlatform, type Eol } from '@/platform';

import { documentStore } from './store.svelte';
import { markDocumentTextUnsaved, syncDocumentText } from './text';

/** NOTE: 1 つの boolean に統合すると、Undo で本文だけ戻したときに EOL の変更が残っていてもダーティが解除される。 */
let textDirty = false;

export function isTextDirty(): boolean {
  return textDirty;
}

export function setDirty(dirty: boolean): void {
  textDirty = dirty;
  refreshDirty();
}

/** NOTE: 1 打鍵ごとに呼ばれるため、値が変わらなければ何もしない。 */
export function refreshDirty(): void {
  // 循環を避けるため、`eol.ts` ではなくストアを参照する。
  const dirty = textDirty || documentStore.eolOverride !== null;
  if (documentStore.isDirty === dirty) return;
  documentStore.isDirty = dirty;
  void getPlatform().setDirty(dirty);
}

export function markDirty(): void {
  setDirty(true);
}

/** NOTE: 基準を更新しないと、保存後に Undo で保存直前の内容へ戻してもダーティのままになる。 */
export function markClean(): void {
  textDirty = false;
  documentStore.eolOverride = null;
  refreshDirty();
  syncDocumentText();
}

export interface UnsavedState {
  textDirty: boolean;
  eolOverride: Eol | null;
}

/** NOTE: 本文を差し替えた直後に呼ぶ。 */
export function restoreUnsaved({ textDirty: dirty, eolOverride }: UnsavedState): void {
  documentStore.eolOverride = eolOverride;
  setDirty(dirty);
  if (dirty) markDocumentTextUnsaved();
  else syncDocumentText();
}
