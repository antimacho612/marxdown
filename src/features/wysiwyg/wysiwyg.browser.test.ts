import { beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { currentEditScope, mountEditor } from '@/features/editor/lazy/editor';
import { initMode, setMode } from '@/features/mode';
import { installLinkHandler, installTaskHandler, previewSurface } from '@/features/preview';
import { toggleTaskAtLine, workspace } from '@/features/workspace';

const TEXT = [
  '# 見出し', // 1
  '',
  '一つ目の **太字** の段落', // 3
  '',
  '二つ目の段落', // 5
  '三行目', // 6
  '',
  '- [ ] 用事', // 8
  '',
  '[リンク](https://example.com/) の段落', // 10
].join('\n');

document.body.innerHTML = '<div id="mx-preview" class="mx-preview"></div><div id="mx-editor" class="mx-editor"></div>';
document.documentElement.style.height = '100%';
document.body.style.gridTemplateRows = '0 600px 0';
const container = document.querySelector<HTMLElement>('#mx-preview');
const host = document.querySelector<HTMLElement>('#mx-editor');
if (!container || !host) throw new Error('受け皿が無い');
const preview = container;
const editor = mountEditor(host);

const openExternal = vi.fn();
installLinkHandler(preview, { currentPath: () => '', open: openExternal, openInNewWindow: openExternal });
installTaskHandler(preview, { toggle: toggleTaskAtLine });

let nextId = 1;

async function open(text = TEXT): Promise<void> {
  const path = `C:/${nextId++}.md`;
  const meta = { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false } as const;
  await workspace.openPayload({ ...meta, content: text }, { scrollTop: 0, remember: false });
  await previewSurface.whenComplete();
}

function blockOf(text: string): HTMLElement {
  const found = [...preview.querySelectorAll<HTMLElement>('.mx-content > *')].find(
    (element) => element !== host && element.offsetHeight > 0 && element.textContent?.includes(text),
  );
  if (!found) throw new Error(`「${text}」のブロックが無い`);
  return found;
}

/** `text` の `offset` 文字目の左端をクリックする。 */
function clickText(text: string, offset = 0, init?: MouseEventInit): void {
  blockOf(text).scrollIntoView({ block: 'nearest' });
  const walker = document.createTreeWalker(blockOf(text), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const at = (node.textContent ?? '').indexOf(text);
    if (at === -1) continue;
    const range = document.createRange();
    range.setStart(node, at + offset);
    range.setEnd(node, at + offset + 1);
    const { left, top, height } = range.getBoundingClientRect();
    const point = { bubbles: true, cancelable: true, clientX: left + 1, clientY: top + height / 2, ...init };
    node.parentElement?.dispatchEvent(new MouseEvent('click', point));
    return;
  }
  throw new Error(`「${text}」が無い`);
}

function clickAt(target: Element, clientY: number): void {
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 200, clientY }));
}

/** 編集している行の範囲とカーソルの位置を `開始-終了@行:列` で返す。 */
function editing(): string {
  const scope = currentEditScope();
  const position = editor.getPosition();
  if (scope.kind !== 'block') return scope.kind;
  return `${scope.start}-${scope.end}@${position?.lineNumber}:${position?.column}`;
}

function visibleBlocks(): string[] {
  return [...preview.querySelectorAll<HTMLElement>('.mx-content > *')]
    .filter((element) => element.offsetHeight > 0)
    .map((element) => (element === host ? '[editor]' : (element.textContent ?? '').trim()));
}

async function edit(line: number, column = 1): Promise<void> {
  editor.setPosition({ lineNumber: line, column });
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => currentEditScope().kind).toBe('block');
  await expect.poll(() => editor.hasTextFocus()).toBe(true);
}

async function pause(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 200);
  });
}

beforeEach(async () => {
  openExternal.mockClear();
  getSelection()?.removeAllRanges();
  await setMode('preview');
  initMode('preview');
  preview.blur();
  await open();
  await setMode('wysiwyg');
  await expect.poll(() => document.activeElement).toBe(preview);
});

describe('編集するブロックを選ぶ', () => {
  it('ブロックをクリックすると、そのブロックだけが Markdown になり、クリックした文字の位置にカーソルが入る', async () => {
    clickText('太字', 1);
    await expect.poll(editing).toBe('3-3@3:9');
    expect(visibleBlocks()).toEqual(['見出し', '[editor]', '二つ目の段落\n三行目', '用事', 'リンク の段落']);
    expect(editor.hasTextFocus()).toBe(true);
  });

  it('別のブロックをクリックすると、前のブロックは編集した内容で描画される', async () => {
    clickText('三行目');
    await expect.poll(editing).toBe('5-6@6:1');
    await userEvent.keyboard('*x*');
    clickText('見出し');
    await expect.poll(editing).toBe('1-1@1:3');
    expect(blockOf('二つ目').getHTML()).toContain('<em>x</em>三行目');
  });

  it('文字を打った直後に別のブロックをクリックしても、クリックしたブロックが編集できる', async () => {
    clickText('一つ目');
    await expect.poll(editing).toBe('3-3@3:1');
    editor.trigger('keyboard', 'type', { text: '追加\n\n' });
    clickText('三行目', 2);
    await expect.poll(editing).toBe('7-8@8:3');
  });

  it('本文の下の余白をクリックすると、最後のブロックの末尾を編集できる', async () => {
    clickAt(preview, blockOf('の段落').getBoundingClientRect().bottom + 1000);
    await expect.poll(editing).toBe('10-10@10:32');
  });

  it('何も書かれていない文書をクリックすると、書き始められる', async () => {
    await setMode('preview');
    await open('');
    await setMode('wysiwyg');
    await expect.poll(editing).toBe('1-1@1:1');
    await userEvent.keyboard('{Escape}');
    await expect.poll(editing).toBe('none');
    clickAt(preview, 100);
    await expect.poll(editing).toBe('1-1@1:1');
    await userEvent.keyboard('# a');
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => preview.querySelector('h1')?.textContent).toBe('a');
  });

  it('Front Matter をクリックすると、区切りの行も含めて編集できる', async () => {
    await open('---\ntitle: 題\n---\n\n<b>html</b>\n\n本文');
    const table = preview.querySelector('.mx-content')?.previousElementSibling;
    if (!table) throw new Error('Front Matter が無い');
    clickAt(table.querySelector('td') ?? table, 0);
    await expect.poll(editing).toBe('1-3@1:1');
    expect(table.getClientRects().length).toBe(0);
    expect(visibleBlocks()).toEqual(['[editor]', 'html', '本文']);
  });

  it('HTML で包まれたブロックをクリックすると、包む HTML も含めて編集でき、描画した表示が重ならない', async () => {
    await open('前\n\n後\n\n<div align="center">\n\n# 題\n\n包まれた段落\n\n</div>\n\n最後');
    clickText('包まれた');
    await expect.poll(editing).toBe('3-11@9:1');
    expect(visibleBlocks()).toEqual(['前', '[editor]', '最後']);
  });

  it('先頭の HTML に包まれたブロックも、包む HTML から編集できる', async () => {
    await open('<div align="center">\n\n# 題\n\n</div>\n\n最後');
    clickText('題');
    await expect.poll(editing).toBe('1-5@3:3');
    expect(visibleBlocks()).toEqual(['[editor]', '最後']);
  });

  it.each([
    ['表', '# 題\n\n| 列 |\n| --- |\n| 値 |\n\n後', '値', '3-5@5:3'],
    ['引用', '前\n\n> 引いた\n> 文章\n\n後', '文章', '3-4@4:3'],
    ['コードブロック', '前\n\n```js\nconst a = 1;\n```\n\n後', 'const', '3-5@4:1'],
    ['注意書き', '前\n\n> [!NOTE]\n> 注意の文\n\n後', '注意の文', '3-4@4:3'],
  ])('%sをクリックすると、前後のブロックを含めずに編集できる', async (_, text, clicked, expected) => {
    await open(text);
    clickText(clicked);
    await expect.poll(editing).toBe(expected);
  });

  it('脚注の定義が後ろにあるブロックを編集しても、脚注の表示は残る', async () => {
    await open('前[^1]\n\n[^1]: 注の中身\n\n後');
    clickText('後');
    await expect.poll(editing).toBe('5-5@5:1');
    expect(preview.querySelector<HTMLElement>('.footnotes')?.offsetHeight).toBeGreaterThan(0);
  });

  it('Marp のスライドは編集の対象にならない', async () => {
    await open('---\nmarp: true\n---\n\n# スライド');
    clickAt(preview.firstElementChild ?? preview, 50);
    await userEvent.keyboard('{Enter}');
    await pause();
    expect(editing()).toBe('none');
  });
});

describe('クリックがほかの操作に使われるとき', () => {
  it('リンクはクリックすると編集になり、Ctrl を押しながらクリックすると開く', async () => {
    const link = preview.querySelector('a');
    link?.setAttribute('href', 'other.md');
    clickText('リンク', 1, { ctrlKey: true });
    await pause();
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(editing()).toBe('none');

    clickText('リンク', 1);
    await expect.poll(editing).toBe('10-10@10:3');
    expect(openExternal).toHaveBeenCalledTimes(1);
  });

  it('チェックボックスをクリックすると、編集を始めずにチェックだけが切り替わる', async () => {
    preview.querySelector<HTMLElement>('.mx-task')?.click();
    await expect.poll(() => editor.getModel()?.getLineContent(8)).toBe('- [x] 用事');
    await pause();
    expect(editing()).toBe('none');
    preview.focus();
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(editor.getModel()?.getValue()).toBe(TEXT);
    await expect.poll(() => preview.querySelector('.mx-task')?.getAttribute('aria-checked')).toBe('false');
  });

  it('文字をドラッグで選択しても、編集を始めない', async () => {
    getSelection()?.selectAllChildren(blockOf('一つ目'));
    clickText('一つ目');
    await pause();
    expect(editing()).toBe('none');
  });
});

describe('文書を描画し終える前の操作', () => {
  it('長い文書の先頭だけを描画した時点でクリックしても、クリックしたブロックだけを編集する', async () => {
    const { headOf } = await import('@/markdown/head');
    const text = Array.from({ length: 12_000 }, (_, index) => `段落 ${index} の文章`).join('\n\n');
    const head = headOf(text) ?? '';
    const last = head.trim().split('\n\n').length - 1;
    expect(last).toBeLessThan(11_999);
    const opening = open(text);
    // 数千ブロックを空き時間に描画するため、CPU の負荷が高いと既定の 1 秒では終わらない。
    const slow = { timeout: 20_000, interval: 50 };
    await expect.poll(() => preview.textContent, slow).toContain(`段落 ${last} の`);
    clickText(`段落 ${last} の`);
    await opening;
    await expect.poll(editing, slow).toBe(`${last * 2 + 1}-${last * 2 + 1}@${last * 2 + 1}:1`);
  }, 60_000);
});

describe('キーでブロックの間を移る', () => {
  it('ブロックの最後の行で下矢印を押すと次のブロックへ、最初の行で上矢印を押すと前のブロックへ移る', async () => {
    await edit(3, 4);
    await userEvent.keyboard('{ArrowDown}');
    await expect.poll(editing).toBe('5-6@5:4');
    await userEvent.keyboard('{ArrowDown}');
    expect(editing()).toBe('5-6@6:4');
    await userEvent.keyboard('{ArrowUp}');
    expect(editing()).toBe('5-6@5:4');
    await userEvent.keyboard('{ArrowUp}');
    await expect.poll(editing).toBe('3-3@3:4');
  });

  it('文書の端では、矢印を押しても編集を続ける', async () => {
    await edit(1, 2);
    await userEvent.keyboard('{ArrowUp}{Backspace}');
    await pause();
    expect(editing()).toMatch(/^1-1@/);
  });

  it('折り返した行の途中では、上下の矢印でブロックの外へ出ない', async () => {
    const long = '長い文章です。'.repeat(40);
    await open(`前\n\n${long}\n\n後`);
    await edit(3);
    await userEvent.keyboard('{ArrowDown}');
    await pause();
    expect(editing()).toMatch(/^3-3@3:[2-9]\d/);
    await userEvent.keyboard('{ArrowUp}');
    expect(editing()).toBe('3-3@3:1');

    clickText('後');
    await expect.poll(editing).toMatch(/^5-5/);
    await userEvent.keyboard('{Home}{ArrowUp}');
    await expect.poll(editing).toMatch(/^3-3@3:(?!1$)\d+$/);
    const { lineNumber = 0, column = 0 } = editor.getPosition() ?? {};
    expect(editor.getTopForPosition(lineNumber, column)).toBe(editor.getTopForPosition(3, long.length + 1));
  });

  it('ブロックの末尾で右矢印を押すと次のブロックの先頭へ、先頭で左矢印を押すと前のブロックの末尾へ移る', async () => {
    await edit(6, 4);
    await userEvent.keyboard('{ArrowRight}');
    await expect.poll(editing).toBe('8-8@8:1');
    await userEvent.keyboard('{ArrowLeft}');
    await expect.poll(editing).toBe('5-6@6:4');
  });

  it('Ctrl+End で文書の末尾へ、Ctrl+Home で文書の先頭へ移る', async () => {
    await edit(5);
    await userEvent.keyboard('{Control>}{End}{/Control}');
    await expect.poll(editing).toBe('10-10@10:32');
    await userEvent.keyboard('{Control>}{Home}{/Control}');
    await expect.poll(editing).toBe('1-1@1:1');
  });

  it('Escape で編集を終えると描画した表示に戻り、Enter で同じブロックの編集に戻る', async () => {
    await edit(5, 3);
    await userEvent.keyboard('**x**{Escape}');
    await expect.poll(editing).toBe('none');
    expect(document.activeElement).toBe(preview);
    expect(blockOf('三行目').getHTML()).toContain('<strong>x</strong>');
    await userEvent.keyboard('{Enter}');
    await expect.poll(editing).toBe('5-6@5:8');
  });

  it('画面の外のブロックへ移ると、そのブロックが見える位置までスクロールする', async () => {
    await open(Array.from({ length: 80 }, (_, index) => `段落 ${index}`).join('\n\n'));
    await edit(1);
    await userEvent.keyboard('{Control>}{End}{/Control}');
    await expect.poll(editing).toMatch(/^159-159/);
    await expect
      .poll(() => host.getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(preview.getBoundingClientRect().bottom);
  });
});

describe('隠れた行に及ぶ操作', () => {
  it('ブロックの先頭で Backspace を押すと、何も消さずに前のブロックも編集する範囲に加わる', async () => {
    await edit(5);
    await userEvent.keyboard('{Backspace}');
    await expect.poll(editing).toBe('3-6@5:1');
    expect(editor.getModel()?.getValue()).toBe(TEXT);
    await userEvent.keyboard('{Backspace}');
    expect(editor.getModel()?.getLineContent(4)).toBe('二つ目の段落');
  });

  it('ブロックの末尾で Delete を押すと、何も消さずに次のブロックも編集する範囲に加わる', async () => {
    await edit(6, 4);
    await userEvent.keyboard('{Delete}');
    await expect.poll(editing).toBe('5-8@6:4');
    expect(editor.getModel()?.getValue()).toBe(TEXT);
  });

  it('Shift+下矢印でブロックの外まで選択すると、次のブロックも編集する範囲に加わる', async () => {
    await edit(6, 2);
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await expect.poll(editing).toBe('5-8@7:1');
    expect(editor.getSelection()).toMatchObject({ startLineNumber: 6, startColumn: 2, endLineNumber: 7 });
  });

  it('Shift を押しながら別のブロックをクリックすると、そこまで選択される', async () => {
    await edit(3, 2);
    clickText('三行目', 1, { shiftKey: true });
    await expect.poll(editing).toBe('3-6@6:2');
    expect(editor.getSelection()).toMatchObject({ startLineNumber: 3, startColumn: 2, endLineNumber: 6 });
  });

  it('すべて選択すると、編集する範囲が文書全体に広がる', async () => {
    await edit(5);
    await userEvent.keyboard('{Control>}a{/Control}');
    await expect.poll(editing).toBe('1-10@10:32');
    expect(visibleBlocks()).toEqual(['[editor]']);
    expect(editor.getModel()?.getValueInRange(editor.getSelection() ?? { ...NOWHERE })).toBe(TEXT);
  });

  it('同じ語を選択に加えて隠れた行に及ぶと、その行まで編集する範囲が広がる', async () => {
    await edit(5, 4);
    editor.setSelection({ startLineNumber: 5, startColumn: 5, endLineNumber: 5, endColumn: 7 });
    await editor.getAction('editor.action.addSelectionToNextFindMatch')?.run();
    await expect.poll(editing).toMatch(/^5-10@/);
  });

  it('別のブロックの変更を元に戻すと、そのブロックの編集に移る', async () => {
    await edit(3);
    await userEvent.keyboard('x');
    clickText('三行目');
    await expect.poll(editing).toBe('5-6@6:1');
    await userEvent.keyboard('{Control>}z{/Control}');
    await expect.poll(editing).toBe('3-3@3:1');
    expect(editor.getModel()?.getValue()).toBe(TEXT);
  });
});

const NOWHERE = { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 };

describe('モードの切り替え', () => {
  it('Edit から切り替えると、カーソルのあるブロックを編集した状態になる', async () => {
    await setMode('edit');
    editor.setPosition({ lineNumber: 6, column: 2 });
    await setMode('wysiwyg');
    await expect.poll(editing).toBe('5-6@6:2');
    expect(editor.hasTextFocus()).toBe(true);
  });

  it('Preview から切り替えると、選ぶまではどのブロックも編集しない', async () => {
    await pause();
    expect(editing()).toBe('none');
    expect(visibleBlocks()).not.toContain('[editor]');
  });

  it('WYSIWYG から Edit に切り替えると、カーソルの位置が残り、画面内に表示される', async () => {
    await open(Array.from({ length: 200 }, (_, index) => `段落 ${index}`).join('\n\n'));
    clickText('段落 150', 3);
    await expect.poll(editing).toBe('301-301@301:4');
    await setMode('edit');
    await expect.poll(editing).toBe('document');
    await expect.poll(() => editor.getVisibleRanges()[0]?.containsPosition({ lineNumber: 301, column: 4 })).toBe(true);
    expect(editor.getPosition()).toMatchObject({ lineNumber: 301, column: 4 });
    expect(host.parentElement).toBe(document.body);
  });

  it('ブロックを移る処理を待つ間に別のモードへ切り替えると、編集面がプレビューに残らない', async () => {
    await edit(3);
    await userEvent.keyboard('x');
    clickText('三行目');
    await setMode('preview');
    await pause();
    expect(editing()).toBe('none');
    expect(host.parentElement).toBe(document.body);
    clickText('三行目');
    await pause();
    expect(editing()).toBe('none');
  });

  it('折りたたんだ見出しは、WYSIWYG から Edit に戻っても折りたたまれたまま残る', async () => {
    await open('# 一\n\n本文\n\n# 二\n\n本文\n\n# 三\n\n本文');
    await setMode('edit');
    await pause();
    editor.setPosition({ lineNumber: 1, column: 1 });
    await editor.getAction('editor.fold')?.run();
    const folded = (): boolean => editor.getTopForLineNumber(3) === editor.getTopForLineNumber(1);
    await expect.poll(folded).toBe(true);
    editor.setPosition({ lineNumber: 7, column: 1 });
    await setMode('wysiwyg');
    await expect.poll(editing).toBe('7-7@7:1');
    await setMode('edit');
    await pause();
    expect(folded()).toBe(true);
  });

  it('編集していないブロックの本文は、記法の書き方も含めて変わらない', async () => {
    const text = '*  項目\n+ 別\n\n__太字__  \n改行\n\n表題\n===\n\n| a|b |\n|-|:-|\n|1 | 2|\n\n\n\n末尾  ';
    await open(text);
    clickText('末尾', 1);
    await expect.poll(editing).toMatch(/^16-16/);
    await userEvent.keyboard('{Home}x{ArrowUp}{ArrowUp}{Escape}');
    await expect.poll(editing).toBe('none');
    expect(editor.getModel()?.getValue()).toBe(text.replace('末尾', 'x末尾'));
  });
});
