import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { renderBlocks } from '@/markdown/pipeline';

import { BlockView } from './blocks';
import { advanceMarks, clearMarks, paintMarks, visitMark } from './lazy/changes';

const PARAGRAPHS = Array.from({ length: 60 }, (_, index) => `段落 ${index}`);

let container: HTMLElement;
let view: BlockView;

beforeEach(() => {
  container = document.createElement('div');
  container.className = 'mx-preview';
  container.style.height = '400px';
  document.body.style.display = 'block';
  document.body.replaceChildren(container);
  view = new BlockView(container);
});

afterEach(() => {
  document.body.removeAttribute('style');
  document.body.replaceChildren();
});

function show(before: string, after: string): void {
  const blocks = renderBlocks(after).blocks;
  view.patch(blocks, null);
  const marks = advanceMarks(null, renderBlocks(before).blocks, blocks, true);
  if (marks !== null) paintMarks(container, blocks, marks);
}

function edited(...changed: number[]): string {
  return PARAGRAPHS.map((text, index) => (changed.includes(index) ? `${text} 変更` : text)).join('\n\n');
}

describe('変更の印の表示', () => {
  it('印を付けても、本文の位置と大きさは変わらない', () => {
    const before =
      '# 見出し\n\n本文\n\n---\n\n消える段落\n\n## 次\n\n```js\nlet a;\n```\n\n| h |\n| --- |\n| a |\n\n> [!TIP]\n> x\n';
    const after = before
      .replace('消える段落\n\n', '')
      .replace('本文', '変わった本文')
      .replace('let a', 'let b')
      .replace('| a |', '| b |');
    show(before, after);
    const elements = [...container.querySelectorAll('.mx-content > :not(.mx-removed)')];
    const rects = (): string[] => elements.map((element) => JSON.stringify(element.getBoundingClientRect()));
    const height = container.scrollHeight;
    expect(container.querySelectorAll('.mx-removed')).toHaveLength(1);
    const marked = rects();

    clearMarks(container);

    expect(container.querySelector('[data-mx-changed], .mx-removed')).toBeNull();
    expect(rects()).toEqual(marked);
    expect(container.scrollHeight).toBe(height);
  });
});

describe('変更への移動', () => {
  function visited(delta: 1 | -1, last: ReturnType<typeof visitMark>): NonNullable<ReturnType<typeof visitMark>> {
    const visit = visitMark(container, delta, last)!;
    const target = container.querySelector(`[data-mx-changed="${visit.index}"]`)!.getBoundingClientRect();
    const frame = container.getBoundingClientRect();
    expect(target.top).toBeGreaterThanOrEqual(frame.top);
    expect(target.bottom).toBeLessThanOrEqual(frame.bottom);
    return visit;
  }

  it('先頭から順に移動し、最後の次は最初に戻る', () => {
    show(edited(), edited(0, 20, 58, 59));

    const first = visited(1, null);
    const second = visited(1, first);
    const third = visited(1, second);
    expect([first.index, second.index, third.index]).toEqual([0, 1, 2]);
    expect(visited(1, third).index).toBe(0);
    expect(visited(-1, first).index).toBe(2);
  });

  it('スクロールした後は、表示中の位置から数える', () => {
    show(edited(), edited(5, 20, 50));
    const first = visited(1, null);

    container.scrollTop = container.scrollHeight / 2;

    expect(visited(1, first).index).toBe(2);
    container.scrollTop = container.scrollHeight / 2;
    expect(visited(-1, first).index).toBe(1);
  });

  it('ブロックの代わりに表示しているエディターには印を付けず、移動先としては使う', () => {
    show(edited(), edited());
    const editor = document.createElement('div');
    editor.className = 'mx-editor';
    editor.style.height = '40px';
    view.hold({ element: editor, lines: () => ({ start: 80, end: 80 }), onEvicted: () => {} });

    show(edited(), edited(39, 40));

    expect(editor.hasAttribute('data-mx-changed')).toBe(false);
    container.querySelector('[data-mx-changed]')?.removeAttribute('data-mx-changed');
    visitMark(container, 1, null);
    const frame = container.getBoundingClientRect();
    expect(editor.getBoundingClientRect().top).toBeGreaterThan(frame.top);
    expect(editor.getBoundingClientRect().bottom).toBeLessThan(frame.bottom);
  });
});
