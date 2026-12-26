/** NOTE: `onDidPaste` は貼り付けの後に発火し、Undo が 2 回に分かれて選択範囲も失われるため使わない。 */
import { shown } from '@/features/workspace';
import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { statusMessage } from '@/lib/status-message.svelte';
import { getPlatform } from '@/platform';

import { byRange, runEdit, textAt, type MarkdownEdit } from './edits';
import type { monaco } from './monaco';

/** 通常の文字列をリンクにしないよう、スキームと `//` を持ち空白を含まない 1 行だけを通す。 */
export function isPastedUrl(text: string): boolean {
  return /^[a-z][\d+.a-z-]*:\/\/\S+$/iu.test(text.trim());
}

export function linkFromUrl(url: string): MarkdownEdit {
  return (model, selections) =>
    byRange(model, selections, ({ from, to }) => {
      const text = textAt(model, from, to);
      const inserted = `[${text}](${url})`;
      return {
        edits: [{ from, to, text: inserted }],
        select: { from: from + inserted.length, to: from + inserted.length },
      };
    });
}

const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

export function imageInClipboard(data: DataTransfer | null): { file: File; extension: string } | null {
  for (const file of data?.files ?? []) {
    const extension = IMAGE_TYPES[file.type.toLowerCase()];
    if (extension !== undefined) return { file, extension };
  }
  return null;
}

export function imageLink(relativePath: string): MarkdownEdit {
  return (model, selections) =>
    byRange(model, selections, ({ from, to }) => {
      const alt = textAt(model, from, to);
      const inserted = `![${alt}](${relativePath})`;
      return {
        edits: [{ from, to, text: inserted }],
        select: { from: from + inserted.length, to: from + inserted.length },
      };
    });
}

async function pasteImage(editor: monaco.editor.IStandaloneCodeEditor, file: File, extension: string): Promise<void> {
  const path = shown.session.meta?.path ?? null;
  if (path === null || path === '') {
    statusMessage.show(t.editor.pasteImageUntitled);
    return;
  }

  try {
    const data = new Uint8Array(await file.arrayBuffer());
    const relative = await getPlatform().files.writeAsset(path, extension, data);
    runEdit(editor, imageLink(relative), 'markdown.paste');
  } catch {
    // 参照先の無いリンクを残さないよう、保存に成功してから挿入する。
    noticeStore.current = { level: 'error', message: t.editor.pasteImageFailed };
  }
}

/** NOTE: `mountEditor` は `model: null` で作るため、この時点では `getDomNode()` が `null` を返す。 */
export function installPaste(editor: monaco.editor.IStandaloneCodeEditor, host: HTMLElement): void {
  host.addEventListener(
    'paste',
    (event) => {
      // NOTE: 画像を貼ったときも、ファイル名などのテキストが同時に入っていることがある。
      const image = imageInClipboard(event.clipboardData);
      if (image) {
        event.preventDefault();
        event.stopPropagation();
        void pasteImage(editor, image.file, image.extension);
        return;
      }

      const url = event.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (!isPastedUrl(url)) return;

      const selections = editor.getSelections() ?? [];
      const main = selections[0];
      if (selections.length !== 1 || !main || main.isEmpty()) return;

      event.preventDefault();
      // NOTE: Monaco は自分のハンドラで貼り付けるため、伝播を止めないと URL がそのまま貼り付けられる。
      event.stopPropagation();
      runEdit(editor, linkFromUrl(url), 'markdown.paste');
    },
    // NOTE: Monaco のハンドラは内側のノードにあるため、捕獲フェーズで先に処理する。
    { capture: true },
  );
}
