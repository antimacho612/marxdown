// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { detachEditor, emptySession, restoreUnsaved, setDocumentText, shown } from '@/features/workspace';

import { mountEditor } from './editor';
import { monaco } from './monaco';

// NOTE: 配色の読み込みがテストの終了後に完了すると、破棄された `document` を参照して不定期に失敗する。
vi.mock('./palette', () => ({
  installEditorPalette: () => Promise.resolve(),
  applyEditorPalette: () => {},
}));

function type(editor: monaco.editor.IStandaloneCodeEditor, text: string): void {
  const model = editor.getModel();
  if (!model) throw new Error('モデルが無い');
  const end = model.getFullModelRange().getEndPosition();
  model.pushEditOperations(null, [{ range: monaco.Range.fromPositions(end, end), text }], () => null);
}

beforeEach(() => {
  detachEditor();
  shown.session = emptySession();
  shown.session.textDirty = false;
  document.body.innerHTML = '<div id="mx-editor"></div>';

  // NOTE: モジュールの評価時に読まれるものは、ここでは間に合わないため `tests/setup.ts` にある。
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
});

describe('Undo でダーティが戻る', () => {
  it('編集前・保存直後まで戻ると dirty が外れる', () => {
    setDocumentText('# hello\n');
    const host = document.querySelector<HTMLElement>('#mx-editor');
    if (!host) throw new Error('受け皿が無い');
    const editor = mountEditor(host);
    const model = editor.getModel();
    if (!model) throw new Error('モデルが無い');

    type(editor, '追記1');
    expect(shown.session.isDirty).toBe(true);

    model.undo();
    expect(model.getValue(monaco.editor.EndOfLinePreference.LF)).toBe('# hello\n');
    expect(shown.session.isDirty).toBe(false);

    model.redo();
    expect(shown.session.isDirty).toBe(true);

    restoreUnsaved(shown.session, { textDirty: false, eolOverride: null });
    expect(shown.session.isDirty).toBe(false);

    type(editor, '追記2');
    expect(shown.session.isDirty).toBe(true);

    model.undo();
    expect(shown.session.isDirty).toBe(false);

    model.redo();
    expect(shown.session.isDirty).toBe(true);
  });
});
