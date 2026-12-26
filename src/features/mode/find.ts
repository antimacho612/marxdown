/**
 * Split では、フォーカスのある側の検索を開く。
 * NOTE: プレビュー検索の `F3` / `Escape` はグローバルに有効なため、同時に開かない。
 */
import { closeEditorSearchLazily, openEditorSearchLazily } from '@/features/editor';
import { openSearchLazily } from '@/features/preview';
import { viewStore } from '@/features/view';

const EDITOR_SELECTOR = '#mx-editor';

let closePreview: (() => void) | null = null;

/** NOTE: 開いたことが無いのに閉じる処理を呼ぶと、`editor` チャンクが読み込まれる。 */
let editorSearchOpened = false;

function editorHasFocus(): boolean {
  const host = document.querySelector<HTMLElement>(EDITOR_SELECTOR);
  const active = document.activeElement;
  return host !== null && active !== null && host.contains(active);
}

function targetOf(): 'preview' | 'editor' {
  if (viewStore.mode === 'preview') return 'preview';
  if (viewStore.mode === 'edit') return 'editor';
  return editorHasFocus() ? 'editor' : 'preview';
}

export async function openFind(): Promise<void> {
  if (targetOf() === 'preview') {
    await closeEditorFind();
    closePreview = await openSearchLazily();
    return;
  }
  closePreviewFind();
  editorSearchOpened = true;
  await openEditorSearchLazily(false);
}

export async function openReplace(): Promise<void> {
  if (viewStore.mode === 'preview') return;
  closePreviewFind();
  editorSearchOpened = true;
  await openEditorSearchLazily(true);
}

export function closePreviewFind(): void {
  closePreview?.();
  closePreview = null;
}

async function closeEditorFind(): Promise<void> {
  if (!editorSearchOpened) return;
  await closeEditorSearchLazily();
}

export function resetFind(): void {
  closePreview = null;
  editorSearchOpened = false;
}
