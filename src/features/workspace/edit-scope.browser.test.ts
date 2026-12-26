/// <reference types="@vitest/browser-playwright" />

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { currentEditScope, mountEditor, onHistoryOutsideScope, setEditScope } from '@/features/editor/lazy/editor';
import type { monaco } from '@/features/editor/lazy/monaco';
import { previewSurface } from '@/features/preview';

import { DocumentSession } from './document-session.svelte';
import { shown } from './shown.svelte';
import { restoreUnsaved, setDocumentText, showDocument } from './text';

const TEXT = ['# 見出し', '', '一つ目の段落', '', '二つ目の段落', '三行目', '', '最後の段落'].join('\n');
const BLOCK = { kind: 'block', start: 5, end: 6 } as const;
const META = { eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false } as const;

document.documentElement.dataset['mxMode'] = 'preview';
document.body.innerHTML = '<div id="mx-preview" class="mx-preview"></div><div id="mx-editor" class="mx-editor"></div>';
const host = document.querySelector<HTMLElement>('#mx-editor');
if (!host) throw new Error('受け皿が無い');
const editor = mountEditor(host);

let nextId = 1;

function open(text = TEXT): DocumentSession {
  const session = new DocumentSession(nextId, { ...META, path: `C:/${nextId}.md` });
  nextId++;
  showDocument(session, text);
  shown.session.textDirty = false;
  return session;
}

/** 空行で区切ったブロックごとに段落を作る。 */
async function render(mode: 'replace' | 'patch' = 'patch'): Promise<void> {
  const blocks: string[] = [];
  let line = 0;
  for (const block of model().getValue().split('\n\n')) {
    blocks.push(block.startsWith('<div>') ? block : `<p data-line="${line}">${block}</p>`);
    line += block.split('\n').length + 1;
  }
  const parsed = {
    blocks,
    outline: [],
    frontMatter: null,
    frontMatterHtml: null,
    parseMs: 0,
    textStats: { chars: 1, words: 1, readingMinutes: 1 },
  };
  const rendered = await previewSurface.render(parsed, { mode, owner: shown.session, baseDir: '' });
  await rendered?.done;
}

function model(): monaco.editor.ITextModel {
  const current = editor.getModel();
  if (current === null) throw new Error('モデルが無い');
  return current;
}

function type(text: string): void {
  editor.trigger('keyboard', 'type', { text });
  editor.pushUndoStop();
}

function insert(line: number, text: string): void {
  model().pushStackElement();
  model().pushEditOperations(
    null,
    [{ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, text }],
    () => null,
  );
  model().pushStackElement();
}

function lineHeight(): number {
  return editor.getTopForLineNumber(6) - editor.getTopForLineNumber(5);
}

function shownText(): string[] {
  const lines = [...document.querySelectorAll<HTMLElement>('#mx-editor .view-line')];
  return lines
    .toSorted((a, b) => a.offsetTop - b.offsetTop)
    .map((line) => (line.textContent ?? '').replaceAll('\u{A0}', ' '));
}

function shownBlocks(): string[] {
  return [...document.querySelectorAll<HTMLElement>('.mx-content > *')]
    .filter((element) => element.offsetHeight > 0)
    .map((element) => (element === host ? '[editor]' : (element.textContent ?? '')));
}

beforeEach(async () => {
  document.documentElement.dataset['mxMode'] = 'preview';
  setEditScope({ kind: 'none' });
  open();
  await render('replace');
});

describe('1 ブロックの編集範囲', () => {
  it('範囲の外の行を表示せず、範囲の中の行だけを表示する', async () => {
    expect(setEditScope(BLOCK)).toEqual(BLOCK);
    await expect.poll(shownText).toEqual(['二つ目の段落', '三行目']);
    expect(shownBlocks()).toEqual(['# 見出し', '一つ目の段落', '[editor]', '最後の段落']);
  });

  it('編集面の高さが、範囲の行の高さと一致する', () => {
    setEditScope(BLOCK);
    expect(lineHeight()).toBeGreaterThan(0);
    expect(host.offsetHeight).toBe(lineHeight() * 2);
  });

  it('改行を打つと範囲が 1 行広がり、高さも増える', () => {
    setEditScope(BLOCK);
    editor.setPosition({ lineNumber: 6, column: 4 });
    type('\n');
    expect(currentEditScope()).toEqual({ kind: 'block', start: 5, end: 7 });
    expect(host.offsetHeight).toBe(lineHeight() * 3);
  });

  it('長い行が折り返すと、行数が同じでも高さが増える', async () => {
    setEditScope(BLOCK);
    const before = host.offsetHeight;
    editor.setPosition({ lineNumber: 6, column: 4 });
    type('長い文章です。'.repeat(60));
    expect(currentEditScope()).toEqual(BLOCK);
    await expect.poll(() => host.offsetHeight).toBeGreaterThan(before);
    expect(host.offsetHeight).toBe(editor.getContentHeight());
  });

  it('範囲より前に行が増えると、範囲が同じブロックを指すようにずれる', async () => {
    setEditScope(BLOCK);
    insert(1, '追加した段落\n\n');
    expect(currentEditScope()).toEqual({ kind: 'block', start: 7, end: 8 });
    await render();
    expect(shownBlocks()).toEqual(['追加した段落', '# 見出し', '一つ目の段落', '[editor]', '最後の段落']);
    await expect.poll(shownText).toEqual(['二つ目の段落', '三行目']);
  });

  it('範囲を文書全体に戻すと、隠した行がすべて表示される', async () => {
    setEditScope(BLOCK);
    document.documentElement.dataset['mxMode'] = 'edit';
    setEditScope({ kind: 'document' });
    await expect.poll(shownText).toEqual(TEXT.split('\n'));
    expect(host.parentElement).toBe(document.body);
    expect(host.style.height).toBe('');
  });

  it('範囲を変えても、本文と未保存の印は変わらない', () => {
    setEditScope(BLOCK);
    setEditScope({ ...BLOCK, start: 3, end: 3 });
    setEditScope({ kind: 'document' });
    expect(model().getValue()).toBe(TEXT);
    expect(shown.session.isDirty).toBe(false);
  });
});

describe('元に戻す操作', () => {
  it('1 ブロックで打った文字を、文書全体に切り替えた後に元に戻せる', () => {
    setEditScope(BLOCK);
    type('追記');
    expect(model().getLineContent(5)).toBe('追記二つ目の段落');
    setEditScope({ kind: 'document' });
    editor.trigger('test', 'undo', null);
    expect(model().getValue()).toBe(TEXT);
  });

  it('文書全体で打った文字を、1 ブロックに切り替えた後に元に戻せる', () => {
    setEditScope({ kind: 'document' });
    editor.setPosition({ lineNumber: 5, column: 1 });
    type('追記');
    setEditScope(BLOCK);
    editor.trigger('test', 'undo', null);
    expect(model().getValue()).toBe(TEXT);
    expect(currentEditScope()).toEqual(BLOCK);
  });

  it('範囲の外の変更を元に戻すと、変わった行が分かる', () => {
    const listener = vi.fn();
    const stop = onHistoryOutsideScope(listener);
    insert(1, '追加した段落\n\n');
    setEditScope({ kind: 'block', start: 7, end: 8 });
    type('追記');

    editor.trigger('test', 'undo', null);
    expect(listener).not.toHaveBeenCalled();
    editor.trigger('test', 'undo', null);
    expect(listener).toHaveBeenLastCalledWith({ start: 1, end: 1 });
    expect(currentEditScope()).toEqual(BLOCK);
    editor.trigger('test', 'redo', null);
    expect(listener).toHaveBeenLastCalledWith({ start: 1, end: 3 });
    stop();
  });

  it('保存した時点まで元に戻すと、範囲に関係なく未保存の印が消える', () => {
    setEditScope(BLOCK);
    type('保存する');
    restoreUnsaved(shown.session, { textDirty: false, eolOverride: null });
    type('追記');
    expect(shown.session.isDirty).toBe(true);
    setEditScope({ kind: 'document' });
    editor.trigger('test', 'undo', null);
    expect(shown.session.isDirty).toBe(false);
  });
});

describe('編集中にほかの操作が重なったとき', () => {
  it('1 ブロックを編集している間に再読み込みすると、範囲を残さず文書全体を読み直す', async () => {
    setEditScope(BLOCK);
    showDocument(shown.session, '読み直した本文');
    await render('replace');
    expect(currentEditScope()).toEqual({ kind: 'none' });
    expect(host.parentElement).toBe(document.body);
    expect(shownBlocks()).toEqual(['読み直した本文']);

    setEditScope({ kind: 'block', start: 1, end: 1 });
    setDocumentText('もう一度');
    expect(currentEditScope()).toEqual({ kind: 'none' });
  });

  it('1 ブロックを編集している間にタブを切り替えると、次のタブに範囲を引き継がない', async () => {
    const first = shown.session;
    setEditScope(BLOCK);
    open('次のタブ\n\n本文');
    await render('replace');
    expect(currentEditScope()).toEqual({ kind: 'none' });
    expect(shownBlocks()).toEqual(['次のタブ', '本文']);

    document.documentElement.dataset['mxMode'] = 'edit';
    setEditScope({ kind: 'document' });
    await expect.poll(shownText).toEqual(['次のタブ', '', '本文']);
    showDocument(first, TEXT);
    await expect.poll(shownText).toEqual(TEXT.split('\n'));
  });

  it('描画を待つ間に範囲を変えても、編集面が描画で消えない', async () => {
    const patched = render();
    setEditScope(BLOCK);
    await patched;
    expect(shownBlocks()).toContain('[editor]');

    const replaced = render('replace');
    setEditScope(BLOCK);
    await replaced;
    expect(host.isConnected).toBe(true);

    setEditScope(BLOCK);
    await render('replace');
    expect(host.isConnected).toBe(true);
    expect(currentEditScope()).toEqual({ kind: 'none' });
  });

  it('ブロックが分かれても、編集面を外さずに分かれたブロックをまとめて置き換える', async () => {
    setEditScope(BLOCK);
    editor.focus();
    editor.setPosition({ lineNumber: 5, column: 7 });
    type('\n');
    await render();
    expect(currentEditScope()).toEqual({ kind: 'block', start: 5, end: 7 });
    expect(shownBlocks()).toEqual(['# 見出し', '一つ目の段落', '[editor]', '最後の段落']);
    expect(editor.hasTextFocus()).toBe(true);
  });

  it('閉じていない HTML で全体を描画し直しても、編集面を外さない', async () => {
    setEditScope(BLOCK);
    editor.focus();
    insert(3, '<div>');
    await render();
    expect(document.querySelector('.mx-content')?.contains(host)).toBe(true);
    expect(editor.hasTextFocus()).toBe(true);
    expect(currentEditScope()).toEqual(BLOCK);
  });

  it('変換の途中で描画が終わっても、変換中の文字が消えない', async () => {
    setEditScope(BLOCK);
    editor.focus();
    editor.setPosition({ lineNumber: 5, column: 1 });
    await cdp().send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 });
    expect(model().getLineContent(5)).toBe('にほん二つ目の段落');
    await render();
    await cdp().send('Input.imeSetComposition', { text: 'にほんご', selectionStart: 4, selectionEnd: 4 });
    await render();
    expect(model().getLineContent(5)).toBe('にほんご二つ目の段落');
    await cdp().send('Input.insertText', { text: '日本語' });
    expect(model().getLineContent(5)).toBe('日本語二つ目の段落');

    await userEvent.keyboard('x');
    expect(model().getLineContent(5)).toBe('日本語x二つ目の段落');
  });
});
