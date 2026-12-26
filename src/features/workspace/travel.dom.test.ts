// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureOpener, documentStore, reloadCurrent } from '@/features/document';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, setPlatform, type DocumentPayload, type Platform } from '@/platform';

import { recentHooks } from './opened';
import { workspace } from './workspace.svelte';

const original = getPlatform();

function payload(path: string): DocumentPayload {
  return {
    path,
    content: `# ${path}\n`,
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 1,
    size: 8,
    readonly: false,
  };
}

function fakeParser(): MarkdownParser {
  return {
    parse: (text) =>
      Promise.resolve({
        id: 1,
        chunks: [`<h1>${text.length}</h1>`],
        blocks: [`<h1>${text.length}</h1>`],
        outline: [],
        frontMatter: null,
        frontMatterHtml: null,
        parseMs: 0.1,
        textStats: { chars: text.length, words: 1, readingMinutes: 1 },
      }),
    dispose: () => {},
  };
}

let container: HTMLElement;
let missing: Set<string>;

/** NOTE: jsdom はレイアウトを持たないため、書き込める値で差し替える。 */
function setScroll(top: number): void {
  container.scrollTop = top;
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);

  missing = new Set();
  setPlatform({
    ...original,
    readDocument: (path: string) =>
      missing.has(path) ? Promise.reject({ kind: 'not-found', message: path }) : Promise.resolve(payload(path)),
    pushRecent: () => Promise.resolve([]),
    removeRecent: () => Promise.resolve([]),
    watchPath: () => Promise.resolve(),
  } as Platform);

  document.body.innerHTML = '<div id="mx-preview"></div>';
  container = document.querySelector('#mx-preview') as HTMLElement;
  let scrollTop = 0;
  Object.defineProperty(container, 'scrollTop', {
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });

  workspace.reset();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...recentHooks() });
  documentStore.meta = null;
});

afterEach(() => {
  setPlatform(original);
  vi.unstubAllGlobals();
});

describe('戻る / 進む (F-NAV-07 / Alt+← / Alt+→)', () => {
  it('リンクで辿った先から元のファイルへ戻れる', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await workspace.goBack();

    expect(documentStore.meta?.path).toBe('a.md');
    expect(workspace.active?.history.canGoForward).toBe(true);

    await workspace.goForward();

    expect(documentStore.meta?.path).toBe('b.md');
  });

  it('読んでいた位置ごと戻る', async () => {
    await workspace.openHere('a.md');
    setScroll(1400);
    await workspace.openHere('b.md');

    expect(container.scrollTop).toBe(0);

    await workspace.goBack();

    expect(container.scrollTop).toBe(1400);
  });

  it('再読み込み（F5 / 外部変更）は履歴に積まない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await reloadCurrent();
    await reloadCurrent();

    await workspace.goBack();

    expect(documentStore.meta?.path).toBe('a.md');
    expect(workspace.active?.history.canGoBack).toBe(false);
  });

  it('履歴を辿る移動そのものは履歴に積まない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await workspace.goBack();
    await workspace.goBack();

    expect(documentStore.meta?.path).toBe('a.md');
  });

  it('戻った先が消えていたら、押した回数と段数がずれない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');
    await workspace.openHere('c.md');
    missing.add('b.md');

    await workspace.goBack();

    expect(documentStore.meta?.path).toBe('c.md');
    expect(documentStore.notice?.level).toBe('error');

    expect(workspace.active?.history.canGoBack).toBe(true);
  });
});
