import { Key } from 'webdriverio';

import {
  editorText,
  enterEditMode,
  focusedFindField,
  focusEditorSurface,
  isSearchPanelOpen,
  openViaForward,
} from '../helpers/app';
import { WORK_DOC } from '../helpers/fixtures';

async function editorLines(): Promise<string[]> {
  const text = await editorText();
  return text.split('\n');
}

async function waitForChange(before: string): Promise<void> {
  await browser.waitUntil(async () => (await editorText()) !== before, {
    timeout: 10_000,
    timeoutMsg: `本文が変わらなかった（${before}）`,
  });
}

async function rightPaneOpen(): Promise<boolean> {
  return browser.execute(() => document.querySelectorAll('.mx-rightpane').length === 1);
}

before(async () => {
  await openViaForward(WORK_DOC, '本文です。');
  await enterEditMode();
  await focusEditorSurface();
  await browser.keys([Key.Control, Key.Home]);
});

describe('行操作 (F-EDIT-07)', () => {
  it('Shift+Alt+↓ で行を複製する', async () => {
    await browser.keys([Key.Shift, Key.Alt, Key.ArrowDown]);

    const lines = await editorLines();
    expect(lines[0]).toBe('# E2E');
    expect(lines[1]).toBe('# E2E');
  });

  /** NOTE: エンジンは近い時刻の変更を 1 つの取り消し単位にまとめるため、操作 1 回ごとに取り消しを検証する。 */
  it('Ctrl+Z で元に戻る (F-EDIT-04)', async () => {
    await browser.keys([Key.Control, 'z']);

    const lines = await editorLines();
    expect(lines[0]).toBe('# E2E');
    expect(lines[1]).toBe('');
  });

  it('Ctrl+Shift+K で行を削除する', async () => {
    await browser.keys([Key.Control, Key.Shift, 'k']);

    const lines = await editorLines();
    expect(lines[0]).toBe('');
    expect(lines[1]).toBe('本文です。');
  });
});

describe('検索と置換 (F-EDIT-05)', () => {
  it('Ctrl+F でエディターの検索パネルが開く', async () => {
    await browser.keys([Key.Control, 'f']);

    await browser.waitUntil(() => isSearchPanelOpen(), {
      timeout: 10_000,
      timeoutMsg: 'エディターの検索パネルが開かなかった',
    });
    expect(await focusedFindField()).toBe('search');
  });

  it('Ctrl+H で置換欄にフォーカスが移る', async () => {
    await browser.keys([Key.Control, 'h']);

    await browser.waitUntil(async () => (await focusedFindField()) === 'replace', {
      timeout: 10_000,
      timeoutMsg: '置換欄にフォーカスが移らなかった',
    });
  });

  it('置換欄に居るまま Escape で閉じられる', async () => {
    await browser.keys([Key.Escape]);

    await browser.waitUntil(async () => !(await isSearchPanelOpen()), {
      timeout: 10_000,
      timeoutMsg: 'Escape でパネルが閉じなかった',
    });
  });
});

describe('アプリのキーとエディターのキーが取り合わない', () => {
  it('Edit モードでもアプリのキーが効く（Ctrl+Alt+B でペイン開閉）', async () => {
    const before = await rightPaneOpen();

    await browser.keys([Key.Control, Key.Alt, 'b']);
    await browser.waitUntil(async () => (await rightPaneOpen()) !== before, {
      timeout: 10_000,
      timeoutMsg: 'Edit モードでペインのキーが効かなかった',
    });

    await browser.keys([Key.Control, Key.Alt, 'b']);
    await browser.waitUntil(async () => (await rightPaneOpen()) === before, { timeout: 10_000 });
  });

  it('Preview で開いた検索は、Edit へ切り替えると閉じる', async () => {
    await browser.keys([Key.Control, Key.Shift, 'v']);
    await browser.waitUntil(() => browser.execute(() => document.documentElement.dataset['mxMode'] === 'preview'), {
      timeout: 10_000,
      timeoutMsg: 'Preview へ戻らなかった',
    });

    await browser.keys([Key.Control, 'f']);
    await browser.waitUntil(() => browser.execute(() => document.querySelectorAll('.mx-search').length === 1), {
      timeout: 10_000,
      timeoutMsg: 'プレビュー内検索が開かなかった',
    });

    await browser.keys([Key.Control, Key.Shift, 'v']);
    await browser.waitUntil(() => browser.execute(() => document.querySelectorAll('.mx-search').length === 0), {
      timeout: 10_000,
      timeoutMsg: 'Edit へ切り替えてもプレビュー内検索が残っている',
    });
  });
});

describe('Markdown 書式 (F-EDIT-08)', () => {
  before(async () => {
    await focusEditorSurface();
    await browser.keys([Key.Control, 'a']);
    await browser.keys('書式の確認');
  });

  it('Ctrl+B で選択範囲を太字にする', async () => {
    await browser.keys([Key.Control, 'a']);
    await browser.keys([Key.Control, 'b']);

    await browser.waitUntil(async () => (await editorText()) === '**書式の確認**', {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+B が届かなかった',
    });
  });

  it('もう一度押すと外れる', async () => {
    await browser.keys([Key.Control, 'a']);
    await browser.keys([Key.Control, 'b']);

    await browser.waitUntil(async () => (await editorText()) === '書式の確認', {
      timeout: 10_000,
      timeoutMsg: '太字が外れなかった',
    });
  });

  it('Ctrl+Alt+2 で見出しになる', async () => {
    await browser.keys([Key.Control, Key.Alt, '2']);

    await browser.waitUntil(async () => (await editorText()) === '## 書式の確認', {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+Alt+2 が届かなかった',
    });
  });

  it('Ctrl+Alt+0 で見出しを解除する', async () => {
    await browser.keys([Key.Control, Key.Alt, '0']);

    await browser.waitUntil(async () => (await editorText()) === '書式の確認', {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+Alt+0 が届かなかった',
    });
  });
});

describe('リストの継続入力 (F-EDIT-09, 10)', () => {
  before(async () => {
    await focusEditorSurface();
    await browser.keys([Key.Control, 'a']);
    await browser.keys('1. a');
  });

  it('Enter で次の項目ができ、番号が 1 つ進む', async () => {
    await browser.keys([Key.Enter]);
    await browser.keys('b');

    await browser.waitUntil(async () => (await editorText()) === '1. a\n2. b', {
      timeout: 10_000,
      timeoutMsg: 'リストが続かなかった',
    });
  });

  it('途中に挿んでも、続きの番号は触らない', async () => {
    await browser.keys([Key.Control, Key.Home]);
    await browser.keys([Key.End]);
    await browser.keys([Key.Enter]);

    await browser.waitUntil(async () => (await editorText()) === '1. a\n2. \n2. b', {
      timeout: 10_000,
      timeoutMsg: '次の項目が 2. で始まらなかった',
    });
  });

  it('空の項目で Enter を押すとリストを抜ける', async () => {
    await browser.keys([Key.Control, Key.End]);
    await browser.keys([Key.Enter]);
    const before = await editorText();
    await browser.keys([Key.Enter]);
    await waitForChange(before);

    const lines = await editorLines();
    expect(lines.at(-1)).not.toMatch(/^\s*\d+[.)] /);
  });

  it('Tab は記法の幅ぶん下げる', async () => {
    await browser.keys([Key.Control, 'a']);
    await browser.keys('1. a');
    await browser.keys([Key.Enter]);
    await browser.keys('b');
    const before = await editorText();

    await browser.keys([Key.Tab]);
    await waitForChange(before);

    expect(await editorText()).toBe('1. a\n   2. b');
  });
});
