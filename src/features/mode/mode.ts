/**
 * NOTE: エディターを破棄すると Undo 履歴が失われるため、表示は属性で切り替える。
 * `display: none` の要素は `scrollTop` を保てないため、保存して戻す。
 */
import { cancelLiveRender, documentStore, renderNow, scrollTopOf, type StoredMeta } from '@/features/document';
import { mountEditorLazily, setEditScopeLazily, setSplitSyncLazily, type EditScope } from '@/features/editor';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { previewElement } from '@/lib/preview-element';
import type { Bootstrap, ViewMode } from '@/platform';

import { closePreviewFind } from './find';

let lastEditingMode: Exclude<ViewMode, 'preview'> = 'edit';

const EDIT_SCOPES: Record<ViewMode, EditScope> = {
  preview: { kind: 'none' },
  edit: { kind: 'document' },
  split: { kind: 'document' },
};

/** 選ばれてからエディターの読み込みが終わるまでの間、切り替え先を持つ。 */
let pending: ViewMode | null = null;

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

/** 起動時のモードで使うエディターを読み込む。読み込めなければ Preview に切り替える。 */
export async function mountInitialEditor(): Promise<void> {
  if (await mountEditor()) applyEditing();
  else await setMode('preview');
}

/**
 * 空の面を表示しないよう、マウントしてから切り替える。
 * 待つ間に別のモードが選ばれたら、後から選ばれたほうだけを適用する。
 */
export async function setMode(mode: ViewMode): Promise<void> {
  pending = null;
  if (viewStore.mode === mode) return;

  if (mode !== 'preview') {
    pending = mode;
    const mounted = await mountEditor();
    if (pending !== mode) return;
    pending = null;
    if (!mounted) return;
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

  applyEditing();

  // NOTE: Edit の間はプレビューを描画していないため、ここで描画する。
  if (!wasVisible && willBeVisible) {
    cancelLiveRender();
    void renderNow();
  }
}

async function mountEditor(): Promise<boolean> {
  try {
    await mountEditorLazily();
    return true;
  } catch {
    documentStore.notice = { level: 'error', message: t.error.editorFailed };
    return false;
  }
}

function applyEditing(): void {
  const { mode } = viewStore;
  void setEditScopeLazily(EDIT_SCOPES[mode]);
  void setSplitSyncLazily(mode === 'split');
}

function chosenMode(): ViewMode {
  return pending ?? viewStore.mode;
}

export async function toggleSplit(): Promise<void> {
  await setMode(chosenMode() === 'split' ? 'edit' : 'split');
}

export async function cycleMode(): Promise<void> {
  const at = CYCLE.indexOf(chosenMode());
  const next = CYCLE[(at + 1) % CYCLE.length] ?? 'preview';
  await setMode(next);
}

export async function togglePreview(): Promise<void> {
  await setMode(chosenMode() === 'preview' ? lastEditingMode : 'preview');
}

function applyModeAttribute(mode: ViewMode): void {
  document.documentElement.dataset['mxMode'] = mode;
}

export function isPreviewVisible(mode: ViewMode): boolean {
  return mode !== 'edit';
}

/** NOTE: 属性の変更直後はレイアウトが確定していないため、次のフレームで設定し直す。 */
function restorePreviewScroll(): void {
  const container = previewElement();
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
  pending = null;
  lastEditingMode = 'edit';
}
