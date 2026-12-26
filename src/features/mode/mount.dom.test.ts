// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/editor/lazy/palette', () => ({
  installEditorPalette: () => Promise.resolve(),
  applyEditorPalette: () => {},
}));

const META = { eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false } as const;

/** エディターは 1 度しかマウントできないため、テストごとに読み込み直す。 */
async function setup() {
  vi.resetModules();
  const document = await import('@/features/document');
  const { showDocument } = await import('@/features/document/text');
  const { setMode } = await import('./mode');
  const { monaco } = await import('@/features/editor/lazy/monaco');
  const open = (id: number, text: string): void => {
    showDocument(new document.DocumentSession(id, { ...META, path: `C:/${id}.md` }), text);
  };
  const shown = (): string | undefined => monaco.editor.getEditors().at(-1)?.getModel()?.getValue();
  return { ...document, setMode, open, shown };
}

beforeEach(() => {
  document.body.innerHTML = '<div id="mx-preview"></div><div id="mx-editor"></div>';
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
});

describe('エディターの読み込みを待つ間の文書', () => {
  it('タブを切り替えると、切り替えた後の文書が編集面に入る', async () => {
    const { setMode, open, shown, getDocumentText } = await setup();
    open(1, '前のタブ');
    const edit = setMode('edit');
    open(2, '次のタブ');
    await edit;
    expect(shown()).toBe('次のタブ');
    expect(getDocumentText()).toBe('次のタブ');
  });

  it('文書を閉じると、閉じた文書の本文が編集面に残らない', async () => {
    const { setMode, open, shown, documentStore, disposeDocument, closeDocument } = await setup();
    open(1, '閉じる文書');
    const edit = setMode('edit');
    disposeDocument(documentStore.session);
    documentStore.session.meta = null;
    closeDocument();
    await edit;
    expect(shown()).toBe('');
  });
});
