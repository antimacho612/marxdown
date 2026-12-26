// @vitest-environment jsdom
/**
 * 保存・読み込みの完了を待つ間に操作したときの回帰テスト（N-REL-01）。
 * 待ち時間は `readDocument` / `writeDocument` を止めて作る。
 * 本文とダーティ状態はエディターのモデルに依存するため、Monaco は実物をマウントする。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mountEditor } from '@/features/editor/lazy/editor';
import { recentHooks, saveThenQuit, workspace, type Tab } from '@/features/workspace';
import type { MarkdownParser } from '@/markdown/parser';
import type { DocumentPayload, FileChange, Platform, SaveResult, WriteRequest } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { setDirty } from './dirty';
import { renderNow } from './live';
import { reloadCurrent } from './open';
import { configureOpener } from './opener';
import { saveAs, saveCurrent } from './save';
import { documentStore } from './store.svelte';
import { getDocumentText } from './text';
import { installFileWatch } from './watch';

vi.mock('@/features/editor/lazy/palette', () => ({
  installEditorPalette: () => Promise.resolve(),
  applyEditorPalette: () => {},
}));

interface Gate {
  passed: Promise<void>;
  open: () => void;
}

function createGate(): Gate {
  let open!: () => void;
  const passed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { passed, open };
}

const disk = new Map<string, { content: string; mtimeMs: number }>();
const reads = new Map<string, Gate>();
const parses = new Map<string, Gate>();
let write: Gate | null = null;
let picked: string | null = null;
let emitChange: (change: FileChange) => void = () => {};
const confirmDiscard = vi.fn<Platform['lifecycle']['confirmDiscard']>();
const quitApp = vi.fn(() => Promise.resolve());

async function readDocument(path: string): Promise<DocumentPayload> {
  await reads.get(path)?.passed;
  const file = disk.get(path);
  if (file === undefined) throw Object.assign(new Error(path), { kind: 'not-found' });
  return {
    path,
    content: file.content,
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: file.mtimeMs,
    size: file.content.length,
    readonly: false,
  };
}

async function writeDocument(request: WriteRequest): Promise<SaveResult> {
  await write?.passed;
  const current = disk.get(request.path)?.mtimeMs ?? null;
  if (current !== request.expectedMtimeMs) return { status: 'conflict', diskMtimeMs: current ?? 0 };
  const mtimeMs = (current ?? 0) + 1;
  disk.set(request.path, { content: request.content, mtimeMs });
  return { status: 'saved', mtimeMs, size: request.content.length };
}

const parser: MarkdownParser = {
  parse: async (text) => {
    await parses.get(text)?.passed;
    return {
      blocks: [text],
      outline: [],
      frontMatter: null,
      frontMatterHtml: null,
      parseMs: 0,
      textStats: { chars: 1, words: 1, readingMinutes: 1 },
    };
  },
  dispose: () => {},
};

document.body.innerHTML = '<div id="mx-preview"></div><div id="mx-editor"></div>';
// jsdom は Range の座標計算を持たない。
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
const editor = mountEditor(document.querySelector<HTMLElement>('#mx-editor') ?? document.body);

function type(text: string): void {
  const model = editor.getModel();
  if (model === null) throw new Error('モデルが無い');
  model.pushStackElement();
  model.pushEditOperations(null, [{ range: model.getFullModelRange(), text }], () => null);
  model.pushStackElement();
}

function tab(name: string): Tab {
  const found = workspace.tabs.find((entry) => entry.meta.path === `${name}.md`);
  if (found === undefined) throw new Error(`${name}.md のタブが無い`);
  return found;
}

function preview(): string {
  return document.querySelector('#mx-preview')?.textContent ?? '';
}

function diskText(name: string): string | undefined {
  return disk.get(`${name}.md`)?.content;
}

function holdRead(name: string): Gate {
  const gate = createGate();
  reads.set(`${name}.md`, gate);
  return gate;
}

function holdWrite(): Gate {
  write = createGate();
  return write;
}

/** 始めた処理が、止めてある読み書きに達するまで進める。 */
function untilWaiting(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** a・b・c を順に開き、c を表示した状態から始める。 */
beforeEach(async () => {
  disk.clear();
  reads.clear();
  parses.clear();
  write = null;
  picked = null;
  confirmDiscard.mockReset().mockResolvedValue('cancel');
  quitApp.mockClear();
  for (const name of ['a', 'b', 'c']) disk.set(`${name}.md`, { content: `disk ${name}`, mtimeMs: 1 });

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  stubPlatform({
    files: {
      readDocument,
      writeDocument,
      pickSavePath: () => Promise.resolve(picked),
      pushRecent: () => Promise.resolve([]),
      removeRecent: () => Promise.resolve([]),
      watchPath: () => Promise.resolve(),
      unwatchPath: () => Promise.resolve(),
      onFileChanged: (handler) => {
        emitChange = handler;
        return () => {};
      },
    },
    lifecycle: { confirmDiscard, quitApp, setDirty: () => Promise.resolve() },
  });

  // eslint-disable-next-line no-await-in-loop -- 閉じると隣のタブの読み込みが始まるため、直列に閉じる
  for (const { id } of workspace.tabs) await workspace.close(id, { confirm: false });
  documentStore.meta = null;
  documentStore.eolOverride = null;
  documentStore.notice = null;
  setDirty(false);
  workspace.reset();
  configureOpener({ parser, softBreak: () => false, syntax: () => [], ...recentHooks() });
  await workspace.openPaths(['a.md', 'b.md', 'c.md']);
});

describe('保存を待つ間の操作', () => {
  it('打った文字は未保存のまま残る', async () => {
    type('edit 1');
    const gate = holdWrite();
    const saving = saveCurrent();
    type('edit 2');
    gate.open();
    await saving;

    expect(diskText('c')).toBe('edit 1');
    expect(documentStore.isDirty).toBe(true);

    editor.getModel()?.undo();
    expect(getDocumentText()).toBe('edit 1');
    expect(documentStore.isDirty).toBe(false);
  });

  it('打った文字が残っていれば終了しない', async () => {
    type('edit 1');
    const gate = holdWrite();
    const quitting = saveThenQuit();
    type('edit 2');
    gate.open();
    await quitting;

    expect(quitApp).not.toHaveBeenCalled();
  });

  it('タブを切り替えても、保存の結果は元のタブへ反映される', async () => {
    type('edit c');
    const gate = holdWrite();
    const saving = saveCurrent();
    await workspace.activate(tab('b').id);
    gate.open();
    await saving;

    expect(documentStore.meta?.path).toBe('b.md');
    expect(tab('c').isDirty).toBe(false);

    await saveCurrent();
    expect(diskText('b')).toBe('disk b');
    expect(diskText('c')).toBe('edit c');

    await workspace.activate(tab('c').id);
    type('edit c2');
    expect(await saveCurrent()).toBe(true);
    expect(diskText('c')).toBe('edit c2');
  });

  it('打ってからタブを切り替えると、元のタブは未保存のまま残る', async () => {
    type('edit 1');
    const gate = holdWrite();
    const saving = saveCurrent();
    type('edit 2');
    await workspace.activate(tab('b').id);
    gate.open();
    await saving;

    expect(tab('c').isDirty).toBe(true);
    await workspace.activate(tab('c').id);
    expect(getDocumentText()).toBe('edit 2');
    expect(await saveCurrent()).toBe(true);
    expect(diskText('c')).toBe('edit 2');
  });

  it('続けて保存しても、自分の書き込みと衝突しない', async () => {
    type('edit 1');
    const gate = holdWrite();
    const first = saveCurrent();
    type('edit 2');
    const second = saveCurrent();
    gate.open();

    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(diskText('c')).toBe('edit 2');
    expect(documentStore.isDirty).toBe(false);
    expect(documentStore.notice).toBeNull();
  });

  it('名前を付けて保存している間に打った文字は、新しいファイルの未保存の変更として残る', async () => {
    type('edit 1');
    picked = 'new.md';
    const gate = holdWrite();
    const saving = saveAs();
    await untilWaiting();
    type('edit 2');
    gate.open();
    await saving;

    expect(diskText('new')).toBe('edit 1');
    expect(documentStore.meta?.path).toBe('new.md');
    expect(getDocumentText()).toBe('edit 2');
    expect(documentStore.isDirty).toBe(true);
    expect(await saveCurrent()).toBe(true);
    expect(diskText('new')).toBe('edit 2');
    expect(diskText('c')).toBe('disk c');
  });

  it('背後へ移った文書の衝突では、表示中の文書への操作を出さない', async () => {
    type('edit c');
    disk.set('c.md', { content: 'external', mtimeMs: 9 });
    const gate = holdWrite();
    const saving = saveCurrent();
    await workspace.activate(tab('b').id);
    gate.open();
    await saving;

    expect(documentStore.notice?.level).toBe('warning');
    expect(documentStore.notice?.actions).toBeUndefined();
    expect(diskText('c')).toBe('external');
    expect(tab('c').isDirty).toBe(true);
  });

  it('「保存する」を選んで閉じる間に打った文字があれば、閉じない', async () => {
    type('edit 1');
    confirmDiscard.mockResolvedValue('save');
    const gate = holdWrite();
    const closing = workspace.close(tab('c').id);
    await untilWaiting();
    type('edit 2');
    gate.open();

    expect(await closing).toBe(false);
    expect(getDocumentText()).toBe('edit 2');
  });
});

describe('切り替え先の読み込みを待つ間の操作', () => {
  it('さらに別のタブへ切り替えても、本文が混ざらない', async () => {
    type('edit c');
    const gate = holdRead('a');
    const first = workspace.activate(tab('a').id);
    await workspace.activate(tab('b').id);
    gate.open();
    await first;

    expect(workspace.active).toBe(tab('b'));
    expect(getDocumentText()).toBe('disk b');
    expect(preview()).toBe('disk b');
    expect(tab('a').text).toBeNull();
    expect(tab('a').isDirty).toBe(false);
    expect(tab('c').text).toBe('edit c');
    expect(tab('c').isDirty).toBe(true);
  });

  it('未保存の元のタブへ戻っても、本文が残る', async () => {
    type('edit c');
    const gate = holdRead('a');
    const first = workspace.activate(tab('a').id);
    await workspace.activate(tab('c').id);
    gate.open();
    await first;

    expect(workspace.active).toBe(tab('c'));
    expect(getDocumentText()).toBe('edit c');
    expect(documentStore.isDirty).toBe(true);
    expect(workspace.tabs).toHaveLength(3);
  });

  it('打った文字は元のタブの未保存の変更として残る', async () => {
    const gate = holdRead('a');
    const switching = workspace.activate(tab('a').id);
    type('edit c');
    gate.open();
    await switching;

    expect(getDocumentText()).toBe('disk a');
    expect(tab('c').text).toBe('edit c');
  });

  it('再読み込みしても、切り替え先のタブに元の文書を読み込まない', async () => {
    const gate = holdRead('a');
    const switching = workspace.activate(tab('a').id);
    await reloadCurrent();
    gate.open();
    await switching;

    expect(documentStore.meta?.path).toBe('a.md');
    expect(workspace.tabs.map((entry) => entry.meta.path)).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('後から始めた切り替えが失敗しても、表示が確定した文書の描画は続く', async () => {
    const parse = createGate();
    parses.set('disk b', parse);
    const toB = workspace.activate(tab('b').id);
    await vi.waitFor(() => expect(documentStore.meta?.path).toBe('b.md'));
    disk.delete('a.md');
    await workspace.activate(tab('a').id);
    parse.open();
    await toB;

    expect(workspace.active).toBe(tab('b'));
    expect(preview()).toBe('disk b');
  });

  it('未保存のタブへ切り替えて描画を待つ間に離れても、本文が残る', async () => {
    type('edit c');
    await workspace.activate(tab('b').id);
    const parse = createGate();
    parses.set('edit c', parse);
    const toC = workspace.activate(tab('c').id);
    await workspace.activate(tab('b').id);
    parse.open();
    await toC;

    expect(tab('c').text).toBe('edit c');
    expect(preview()).toBe('disk b');
  });

  it('切り替え先の描画を待つ間にさらに離れても、前の文書の位置を控えに入れない', async () => {
    const element = document.querySelector<HTMLElement>('#mx-preview');
    if (element === null) throw new Error('プレビューが無い');
    tab('b').scrollTop = 50;
    element.scrollTop = 700;
    const parse = createGate();
    parses.set('disk b', parse);
    const toB = workspace.activate(tab('b').id);
    await vi.waitFor(() => expect(documentStore.meta?.path).toBe('b.md'));
    await workspace.activate(tab('a').id);
    parse.open();
    await toB;

    expect(tab('b').scrollTop).toBe(50);
    expect(tab('c').scrollTop).toBe(700);
  });

  it('切り替える前の文書のパース結果を、切り替えた後に描画しない', async () => {
    type('edit c');
    const parse = createGate();
    parses.set('edit c', parse);
    const rendering = renderNow();
    await workspace.activate(tab('b').id);
    parse.open();
    await rendering;

    expect(preview()).toBe('disk b');
  });

  it('切り替え先の描画を待つ間に打った文字も描画する', async () => {
    const parse = createGate();
    parses.set('disk b', parse);
    const toB = workspace.activate(tab('b').id);
    await vi.waitFor(() => expect(documentStore.meta?.path).toBe('b.md'));
    type('edit b');
    parse.open();
    await toB;

    await vi.waitFor(() => expect(preview()).toBe('edit b'));
  });

  it('閉じたタブの本文を、次のタブの読み込み中に保存しない', async () => {
    type('edit c');
    const gate = holdRead('b');
    const closing = workspace.close(tab('c').id, { confirm: false });

    expect(await saveCurrent()).toBe(false);
    gate.open();
    await closing;

    expect(diskText('c')).toBe('disk c');
    expect(documentStore.meta?.path).toBe('b.md');
  });
});

describe('再読み込みを待つ間の編集', () => {
  it('破棄してよいかを尋ね、取り消せば残る', async () => {
    const gate = holdRead('c');
    const reloading = reloadCurrent();
    await untilWaiting();
    type('edit c');
    gate.open();
    await reloading;

    expect(confirmDiscard).toHaveBeenCalledOnce();
    expect(getDocumentText()).toBe('edit c');
    expect(documentStore.isDirty).toBe(true);
  });

  it('外部の変更による再読み込みでは、編集を残して選択肢を出す', async () => {
    installFileWatch();
    const gate = holdRead('c');
    emitChange({ path: 'c.md', kind: 'modified', mtimeMs: 2 });
    await untilWaiting();
    type('edit c');
    gate.open();
    await vi.waitFor(() => expect(documentStore.notice?.actions).toHaveLength(2));

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(getDocumentText()).toBe('edit c');
    expect(documentStore.isDirty).toBe(true);
  });
});

describe('未保存のタブへ戻った後の Undo', () => {
  it('打った分を取り消しても、未保存のまま残る', async () => {
    type('edit c');
    await workspace.activate(tab('b').id);
    await workspace.activate(tab('c').id);
    type('edit c2');
    editor.getModel()?.undo();

    expect(getDocumentText()).toBe('edit c');
    expect(documentStore.isDirty).toBe(true);
  });
});
