import { expect, it } from 'vitest';

import { DocumentSession, documentStore, setDocumentText } from '@/features/document';
import { currentEditScope, mountEditor } from '@/features/editor/lazy/editor';
import { previewSurface } from '@/features/preview';

import { initMode, setMode } from './mode';

const LINES = Array.from({ length: 200 }, (_, index) => `段落 ${index}`);

document.body.innerHTML = '<div id="mx-preview" class="mx-preview"></div><div id="mx-editor" class="mx-editor"></div>';
document.body.style.height = '600px';
const preview = document.querySelector<HTMLElement>('#mx-preview');
const host = document.querySelector<HTMLElement>('#mx-editor');
if (!preview || !host) throw new Error('受け皿が無い');

documentStore.session = new DocumentSession(1, null);
setDocumentText(LINES.join('\n\n'));
initMode('preview');
await previewSurface.render(
  {
    blocks: LINES.map((text, index) => `<p data-line="${index * 2}">${text}</p>`),
    outline: [],
    frontMatter: null,
    frontMatterHtml: null,
    parseMs: 0,
    textStats: { chars: 1, words: 1, readingMinutes: 1 },
  },
  { mode: 'patch', owner: documentStore.session, baseDir: '' },
);
const editor = mountEditor(host);

function nextFrames(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
}

it('Preview、Edit、Split を行き来しても、カーソルとスクロール位置が残る', async () => {
  await setMode('edit');
  await expect.poll(() => editor.getLayoutInfo().height).toBe(host.clientHeight);
  editor.setPosition({ lineNumber: 101, column: 3 });
  editor.setScrollTop(1500);
  // NOTE: Monaco は先頭の行を描画時に記録する。描画前に隠すと、幅が変わったときに位置を復元できない。
  await nextFrames();

  await setMode('preview');
  await expect.poll(currentEditScope).toEqual({ kind: 'none' });
  await setMode('edit');
  await expect.poll(currentEditScope).toEqual({ kind: 'document' });
  await expect.poll(() => editor.getScrollTop()).toBe(1500);

  await setMode('split');
  await nextFrames();
  expect(editor.getPosition()).toMatchObject({ lineNumber: 101, column: 3 });
  expect(editor.getScrollTop()).toBe(1500);
});

/** NOTE: 同期は `setMode` の完了より後に始まるため、始まるまで位置を変え続ける。 */
function previewTopAfterScrolling(top: number): number {
  editor.setScrollTop(editor.getScrollTop() === top ? top + 1 : top);
  return preview?.scrollTop ?? Number.NaN;
}

it('Split のときだけスクロールが同期する', async () => {
  await setMode('split');
  await expect.poll(() => previewTopAfterScrolling(0)).toBeLessThan(10);
  await expect.poll(() => previewTopAfterScrolling(2000)).toBeGreaterThan(500);

  await setMode('edit');
  await setMode('preview');
  await expect.poll(currentEditScope).toEqual({ kind: 'none' });
  await nextFrames();
  const before = preview.scrollTop;
  editor.setScrollTop(0);
  await nextFrames();
  expect(preview.scrollTop).toBe(before);
});
