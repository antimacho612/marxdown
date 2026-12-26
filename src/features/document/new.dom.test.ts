// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { openUntitledTab, recentStore, resetTabs, tabsStore, workspaceOpenerHooks } from '@/features/workspace';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, setPlatform, type Platform } from '@/platform';

const { configureOpener } = await import('./open');
const { documentStore } = await import('./store.svelte');
const { setDirty } = await import('./dirty');

const original = getPlatform();

function fakeParser(): MarkdownParser {
  return {
    parse: (text) =>
      Promise.resolve({
        id: 1,
        chunks: [`<p>${text.length}</p>`],
        blocks: [`<p>${text.length}</p>`],
        outline: [],
        frontMatter: null,
        frontMatterHtml: null,
        parseMs: 0.1,
        textStats: { chars: text.length, words: 0, readingMinutes: 1 },
      }),
    dispose: () => {},
  };
}

const pushRecent = vi.fn(() => Promise.resolve([]));
const watchPath = vi.fn(() => Promise.resolve());
const confirmDiscard = vi.fn(() => Promise.resolve('discard' as const));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);

  document.body.innerHTML = '<div id="mx-preview"></div>';
  documentStore.meta = null;
  documentStore.notice = null;
  documentStore.statusMessage = null;
  documentStore.eolOverride = null;
  setDirty(false);
  recentStore.entries = [];

  pushRecent.mockClear();
  watchPath.mockClear();
  confirmDiscard.mockClear();

  setPlatform({
    ...original,
    pushRecent,
    watchPath,
    confirmDiscard,
    setDirty: () => Promise.resolve(),
  } as unknown as Platform);
  resetTabs();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...workspaceOpenerHooks() });
});

describe('新規ファイル', () => {
  it('パスを持たない空の文書が開く', async () => {
    expect(await openUntitledTab()).toBe(true);

    expect(documentStore.meta).not.toBeNull();
    expect(documentStore.meta?.path).toBeNull();
    expect(documentStore.meta?.encoding).toBe('utf8');
    expect(documentStore.meta?.eol).toBe('lf');
    expect(documentStore.meta?.bom).toBe(false);
    expect(documentStore.isDirty).toBe(false);
  });

  it('最近開いたファイルにも監視にも載せない', async () => {
    await openUntitledTab();

    expect(pushRecent).not.toHaveBeenCalled();
    expect(watchPath).not.toHaveBeenCalled();
  });

  it('新しいタブとして開く。いまの文書は残る', async () => {
    await openUntitledTab();
    setDirty(true);

    await openUntitledTab();

    expect(tabsStore.tabs).toHaveLength(2);
    expect(confirmDiscard).not.toHaveBeenCalled();
  });
});
