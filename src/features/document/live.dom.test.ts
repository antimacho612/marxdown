// @vitest-environment jsdom
/** NOTE: jsdom はレイアウトを持たないため、スクロール位置の切り詰めを再現する。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { viewStore } from '@/features/view';
import type { OutlineItem } from '@/markdown/plugins/line-map';
import type { ParseResult } from '@/markdown/protocol';
import type { DocumentMeta } from '@/platform';

import { documentStore } from './store.svelte';

const BLOCKS = 5;
const BLOCK_HEIGHT = 200;
const VIEWPORT_HEIGHT = 100;

let texts: string[] = [];
let headings: OutlineItem[] = [];
let parses = 0;

function parsed(): ParseResult {
  const blocks = texts.map((text, index) => `<p data-line="${index * 2}">${text}</p>\n`);
  return {
    id: 1,
    chunks: blocks,
    blocks,
    outline: headings,
    frontMatter: null,
    frontMatterHtml: null,
    parseMs: 0.5,
    textStats: { chars: 1, words: 1, readingMinutes: 1 },
  };
}

vi.mock('./open', () => ({
  getParser: () => ({
    parse: () => {
      parses++;
      return Promise.resolve(parsed());
    },
    dispose: () => {},
  }),
  getParseOptions: () => ({ breaks: false, syntax: [] }),
}));

const { latestOutline, renderNow, resetLiveRender, scheduleLiveRender } = await import('./live');
const { paint } = await import('@/features/preview');

const META: DocumentMeta = {
  path: 'C:/notes/a.md',
  eol: 'lf',
  bom: false,
  encoding: 'utf8',
  mtimeMs: 1,
  size: 1,
  readonly: false,
};

let history: number[] = [];

function installScrollClamp(container: HTMLElement): void {
  let value = 0;
  Object.defineProperty(container, 'scrollTop', {
    configurable: true,
    get: () => value,
    set: (next: number) => {
      const max = Math.max(0, container.querySelectorAll('p').length * BLOCK_HEIGHT - VIEWPORT_HEIGHT);
      value = Math.max(0, Math.min(next, max));
      history.push(value);
    },
  });
}

async function flushIdle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function paragraphs(): Element[] {
  return [...container.querySelectorAll('p')];
}

let container: HTMLElement;

beforeEach(async () => {
  resetLiveRender();
  document.body.innerHTML = '<div id="mx-preview"></div>';
  const found = document.querySelector<HTMLElement>('#mx-preview');
  if (!found) throw new Error('#mx-preview が無い');
  container = found;
  installScrollClamp(container);

  documentStore.meta = { ...META };
  viewStore.mode = 'split';

  texts = Array.from({ length: BLOCKS }, (_, index) => `段落 ${index}`);
  const initial = parsed();
  await paint(container, initial.chunks, initial.frontMatterHtml, initial.blocks).done;
  container.scrollTop = 700;
  history = [];
  headings = [];
  parses = 0;
});

describe('再描画とスクロール位置 (#148 / #159)', () => {
  it('文書の長さが変わらない入力では、スクロール位置が一度も変わらない', async () => {
    texts[3] = '段落 3 を編集';

    await renderNow();
    await flushIdle();

    expect(container.scrollTop).toBe(700);
    expect(history.every((value) => value === 700)).toBe(true);
    expect(paragraphs()[3]?.textContent).toBe('段落 3 を編集');
  });

  it('変わっていない段落の要素は作り直さない', async () => {
    const before = paragraphs();
    texts[3] = '段落 3 を編集';

    await renderNow();

    const after = paragraphs();
    expect(after.filter((p, index) => p === before[index])).toHaveLength(BLOCKS - 1);
    expect(after[3]).not.toBe(before[3]);
  });

  it('段落が増えても、表示している位置より上の要素は残る', async () => {
    const before = paragraphs();
    texts.push('段落 5');

    await renderNow();

    expect(container.scrollTop).toBe(700);
    expect(paragraphs().slice(0, BLOCKS)).toEqual(before);
  });
});

describe('latestOutline', () => {
  const HEADING: OutlineItem = { level: 1, text: 'A', line: 0, slug: 'a' };

  it('Edit で本文が変わっていれば、パースし直した見出しを返す', async () => {
    viewStore.mode = 'edit';
    headings = [HEADING];

    scheduleLiveRender();
    const outline = await latestOutline();

    expect(parses).toBe(1);
    expect(outline).toEqual([HEADING]);
  });

  it('本文が変わっていなければパースしない', async () => {
    viewStore.mode = 'edit';

    await latestOutline();

    expect(parses).toBe(0);
  });

  it('Split で予約中の再描画は前倒しし、2 回パースしない', async () => {
    headings = [HEADING];

    scheduleLiveRender();
    const outline = await latestOutline();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(parses).toBe(1);
    expect(outline).toEqual([HEADING]);
  });

  it('実行中の再描画があれば、それを待つだけでパースし直さない', async () => {
    viewStore.mode = 'edit';
    headings = [HEADING];

    scheduleLiveRender();
    const running = renderNow();
    const outline = await latestOutline();
    await running;

    expect(parses).toBe(1);
    expect(outline).toEqual([HEADING]);
  });

  it('Preview ではパースしない', async () => {
    viewStore.mode = 'preview';

    scheduleLiveRender();
    await latestOutline();

    expect(parses).toBe(0);
  });
});
