/**
 * NOTE: エディターを破棄すると Undo 履歴が失われるため、表示は属性で切り替える。
 * `display: none` の要素は `scrollTop` を保てないため、保存して戻す。
 */
import { cancelLiveRender, documentStore, renderNow, scrollTopOf, type StoredMeta } from '@/features/document';
import { mountEditorLazily, relayoutEditorLazily, setSplitSyncLazily } from '@/features/editor';
import { viewStore } from '@/features/view';
import type { Bootstrap, ViewMode } from '@/platform';

import { closePreviewFind } from './find';

const PREVIEW_SELECTOR = '#mx-preview';

let lastEditingMode: Exclude<ViewMode, 'preview'> = 'edit';

/** TODO: WYSIWYG（F-MODE-04）を実装したら要素を追加する。 */
const CYCLE: ViewMode[] = ['preview', 'edit', 'split'];

/** TODO: ファイル単位の記憶（F-MODE-08）と設定キー `defaultMode` は未実装である。 */
export function decideInitialMode(bootstrap: Bootstrap | null, meta: StoredMeta | null): ViewMode {
  if (bootstrap?.mode) return bootstrap.mode;
  if (meta?.readonly === true) return 'preview';
  return 'preview';
}

export function initMode(mode: ViewMode): void {
  viewStore.mode = mode;
  if (mode !== 'preview') lastEditingMode = mode;
  applyModeAttribute(mode);
}

/** 空の面を表示しないよう、マウントしてから切り替える。 */
export async function setMode(mode: ViewMode): Promise<void> {
  if (viewStore.mode === mode) return;

  if (mode !== 'preview') {
    await mountEditorLazily();
    lastEditingMode = mode;
  }

  // NOTE: モードで判定すると、Preview と Split の間の移動でも検索が閉じ、スクロール位置が保存される。
  const wasVisible = isPreviewVisible(viewStore.mode);
  const willBeVisible = isPreviewVisible(mode);

  if (wasVisible && !willBeVisible) {
    const { session } = documentStore;
    session.scrollTop = scrollTopOf(session);
    // NOTE: パネルは `document.body` にあるため、閉じないと非表示の面の上に残る。
    closePreviewFind();
  }

  viewStore.mode = mode;
  applyModeAttribute(mode);

  if (!wasVisible && willBeVisible) restorePreviewScroll();

  if (isEditorVisible(mode)) void relayoutEditorLazily();

  void setSplitSyncLazily(mode === 'split');

  // NOTE: Edit の間はプレビューを描画していないため、ここで描画する。
  if (!wasVisible && willBeVisible) {
    cancelLiveRender();
    void renderNow();
  }
}

export async function toggleSplit(): Promise<void> {
  await setMode(viewStore.mode === 'split' ? 'edit' : 'split');
}

export async function cycleMode(): Promise<void> {
  const at = CYCLE.indexOf(viewStore.mode);
  const next = CYCLE[(at + 1) % CYCLE.length] ?? 'preview';
  await setMode(next);
}

export async function togglePreview(): Promise<void> {
  await setMode(viewStore.mode === 'preview' ? lastEditingMode : 'preview');
}

function applyModeAttribute(mode: ViewMode): void {
  document.documentElement.dataset['mxMode'] = mode;
}

export function isPreviewVisible(mode: ViewMode): boolean {
  return mode !== 'edit';
}

export function isEditorVisible(mode: ViewMode): boolean {
  return mode !== 'preview';
}

/** NOTE: 属性の変更直後はレイアウトが確定していないため、次のフレームで設定し直す。 */
function restorePreviewScroll(): void {
  const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  const { session } = documentStore;
  const { scrollTop } = session;
  if (!container) return;

  // NOTE: 非表示にする前の位置をブラウザーが復元するため、先頭へ戻す場合も設定する。
  container.scrollTop = scrollTop;
  requestAnimationFrame(() => {
    if (documentStore.session === session && container.scrollTop < scrollTop) container.scrollTop = scrollTop;
  });
}

export function resetMode(): void {
  lastEditingMode = 'edit';
}
