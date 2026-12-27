/**
 * NOTE: エディターを破棄すると Undo 履歴が失われるため、表示は属性で切り替える。
 * `display: none` の要素は `scrollTop` を保てないため、保存して戻す。
 */
import { mountEditorLazily, setEditScopeLazily, setSplitSyncLazily, type EditScope } from '@/features/editor';
import { viewStore } from '@/features/view';
import { liveRender, scrollTopOf, shown, type StoredMeta } from '@/features/workspace';
import { wysiwyg } from '@/features/wysiwyg';
import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { previewElement } from '@/lib/preview-element';
import type { Bootstrap, ViewMode } from '@/platform';

import { find } from './find';

let lastEditingMode: Exclude<ViewMode, 'preview'> = 'edit';

const EDIT_SCOPES: Record<ViewMode, EditScope> = {
  preview: { kind: 'none' },
  edit: { kind: 'document' },
  split: { kind: 'document' },
  // ブロックを選ぶまでは、どこも編集しない。
  wysiwyg: { kind: 'none' },
};

/** 選ばれてからエディターの読み込みが終わるまでの間、切り替え先を持つ。 */
let pending: ViewMode | null = null;

const CYCLE: ViewMode[] = ['preview', 'edit', 'split', 'wysiwyg'];

/** TODO: ファイル単位の記憶（F-MODE-08）と設定キー `defaultMode` は未実装である。 */
export function decideInitialMode(bootstrap: Bootstrap | null, meta: StoredMeta | null): ViewMode {
  if (bootstrap?.mode) return bootstrap.mode;
  if (meta?.readonly === true) return 'preview';
  return 'preview';
}

export function initMode(mode: ViewMode): void {
  viewStore.mode = mode;
  pending = null;
  lastEditingMode = mode === 'preview' ? 'edit' : mode;
  applyModeAttribute(mode);
}

/** 起動時のモードで使うエディターを読み込む。読み込めなければ Preview に切り替える。 */
export async function mountInitialEditor(): Promise<void> {
  if (await mountEditor()) applyEditing(false);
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
  const wasEditingDocument = EDIT_SCOPES[viewStore.mode].kind === 'document';
  const wasVisible = isPreviewVisible(viewStore.mode);
  const willBeVisible = isPreviewVisible(mode);

  if (wasVisible && !willBeVisible) {
    const { session } = shown;
    session.scrollTop = scrollTopOf(session);
    // NOTE: パネルは `document.body` にあるため、閉じないと非表示の面の上に残る。
    find.closePreview();
  }

  viewStore.mode = mode;
  applyModeAttribute(mode);

  if (!wasVisible && willBeVisible) restorePreviewScroll();

  // NOTE: Edit の間はプレビューを描画していないため、ここで描画する。
  if (!wasVisible && willBeVisible) {
    liveRender.cancel();
    void liveRender.renderNow();
  }

  applyEditing(wasEditingDocument);
}

async function mountEditor(): Promise<boolean> {
  try {
    await mountEditorLazily();
    return true;
  } catch {
    noticeStore.current = { level: 'error', message: t.error.editorFailed };
    return false;
  }
}

function applyEditing(resume: boolean): void {
  const { mode } = viewStore;
  wysiwyg.stop();
  void setEditScopeLazily(EDIT_SCOPES[mode]).then(() => {
    if (mode === 'wysiwyg' && viewStore.mode === mode) return wysiwyg.start(resume);
    return undefined;
  });
  void setSplitSyncLazily(mode === 'split');
}

/** 新しい文書を書き始められる状態にする。 */
export async function startWriting(): Promise<void> {
  if (viewStore.mode === 'wysiwyg') await wysiwyg.resume();
  else await setMode('edit');
}

/** 文書全体を表示しないと使えない操作のために、WYSIWYG から Edit に切り替える。 */
export async function leaveWysiwyg(): Promise<void> {
  if (viewStore.mode === 'wysiwyg') await setMode('edit');
}

export async function toggleWysiwyg(): Promise<void> {
  await setMode(chosenMode() === 'wysiwyg' ? 'preview' : 'wysiwyg');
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
  const { session } = shown;
  const { scrollTop } = session;
  if (!container) return;

  // NOTE: 非表示にする前の位置をブラウザーが復元するため、先頭へ戻す場合も設定する。
  container.scrollTop = scrollTop;
  requestAnimationFrame(() => {
    if (shown.session === session && container.scrollTop < scrollTop) container.scrollTop = scrollTop;
  });
}
