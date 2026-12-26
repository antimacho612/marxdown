/**
 * Split では、フォーカスのある側の検索を開く。
 * NOTE: プレビュー検索の `F3` / `Escape` はグローバルに有効なため、同時に開かない。
 */
import { closeEditorSearchLazily, openEditorSearchLazily } from '@/features/editor';
import { openSearchLazily } from '@/features/preview';
import { viewStore } from '@/features/view';
import { wysiwyg } from '@/features/wysiwyg';

const EDITOR_SELECTOR = '#mx-editor';

export class Find {
  #closePreview: (() => void) | null = null;

  /** NOTE: 開いたことが無いのに閉じる処理を呼ぶと、`editor` チャンクが読み込まれる。 */
  #editorSearchOpened = false;

  async open(): Promise<void> {
    if (targetOf() === 'preview') {
      if (this.#editorSearchOpened) await closeEditorSearchLazily();
      // 編集中のブロックは描画していないため、描画した表示に戻してから検索する。
      await wysiwyg.leave();
      this.#closePreview = await openSearchLazily();
      return;
    }
    await this.#openInEditor(false);
  }

  async openReplace(): Promise<void> {
    if (viewStore.mode === 'preview' || viewStore.mode === 'wysiwyg') return;
    await this.#openInEditor(true);
  }

  closePreview(): void {
    this.#closePreview?.();
    this.#closePreview = null;
  }

  async #openInEditor(replace: boolean): Promise<void> {
    this.closePreview();
    this.#editorSearchOpened = true;
    await openEditorSearchLazily(replace);
  }
}

export const find = new Find();

function editorHasFocus(): boolean {
  const host = document.querySelector<HTMLElement>(EDITOR_SELECTOR);
  const active = document.activeElement;
  return host !== null && active !== null && host.contains(active);
}

function targetOf(): 'preview' | 'editor' {
  if (viewStore.mode === 'preview' || viewStore.mode === 'wysiwyg') return 'preview';
  if (viewStore.mode === 'edit') return 'editor';
  return editorHasFocus() ? 'editor' : 'preview';
}
