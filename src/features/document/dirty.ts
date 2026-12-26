/** 循環を避けるため `save.ts` と分ける。 */
import type { Eol } from '@/platform';

import { documentStore } from './store.svelte';
import { markDocumentTextUnsaved, syncDocumentText } from './text';

export function isTextDirty(): boolean {
  return documentStore.session.textDirty;
}

export function setDirty(dirty: boolean): void {
  documentStore.session.textDirty = dirty;
}

export function markDirty(): void {
  setDirty(true);
}

/** NOTE: 基準を更新しないと、保存後に Undo で保存直前の内容へ戻してもダーティのままになる。 */
export function markClean(): void {
  setDirty(false);
  documentStore.eolOverride = null;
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
