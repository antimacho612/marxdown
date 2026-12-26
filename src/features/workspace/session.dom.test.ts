// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureOpener, documentStore, setDirty } from '@/features/document';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, setPlatform, type DocumentPayload, type Platform, type RecentEntry } from '@/platform';

import { recentHooks } from './opened';
import { resetSessionWatch, restoreSession, watchSession } from './session.svelte';
import { workspace } from './workspace.svelte';

const original = getPlatform();

let setSession: ReturnType<typeof vi.fn>;
let pushRecent: ReturnType<typeof vi.fn>;
let stopWatch: (() => void) | null = null;

function payload(path: string): DocumentPayload {
  const content = `# ${path}\n`;
  return { path, content, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size: content.length, readonly: false };
}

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
        textStats: { chars: text.length, words: 1, readingMinutes: 1 },
      }),
    dispose: () => {},
  };
}

function tabPaths(): (string | null)[] {
  return workspace.tabs.map((tab) => tab.meta.path);
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);
  document.body.innerHTML = '<div id="mx-preview"></div>';

  setSession = vi.fn(() => Promise.resolve());
  pushRecent = vi.fn((path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[]));

  setPlatform({
    ...original,
    readDocument: (path: string) => Promise.resolve(payload(path)),
    pushRecent,
    removeRecent: () => Promise.resolve([] as RecentEntry[]),
    watchPath: () => Promise.resolve(),
    unwatchPath: () => Promise.resolve(),
    setDirty: () => Promise.resolve(),
    setSession,
  } as Platform);

  documentStore.meta = null;
  setDirty(false);
  workspace.reset();
  resetSessionWatch();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...recentHooks() });
});

afterEach(() => {
  stopWatch?.();
  stopWatch = null;
  setPlatform(original);
  vi.unstubAllGlobals();
});

describe('復元', () => {
  it('表示していたタブ以外を元の位置へ開き直す', async () => {
    await workspace.openHere('C:/work/b.md');

    restoreSession(['C:/work/a.md', 'C:/work/b.md', 'C:/work/c.md'], 1);

    expect(tabPaths()).toEqual(['C:/work/a.md', 'C:/work/b.md', 'C:/work/c.md']);
    expect(workspace.active?.meta.path).toBe('C:/work/b.md');
  });

  it('表示していたタブ以外は、表示するまで読み込まない', async () => {
    const readDocument = vi.fn((path: string) => Promise.resolve(payload(path)));
    setPlatform({ ...getPlatform(), readDocument } as Platform);
    await workspace.openHere('C:/work/b.md');
    readDocument.mockClear();

    restoreSession(['C:/work/a.md', 'C:/work/b.md'], 1);
    expect(readDocument).not.toHaveBeenCalled();

    const restored = workspace.tabs[0];
    if (restored === undefined) throw new Error('タブが無い');
    await workspace.activate(restored.id);
    expect(readDocument).toHaveBeenCalledTimes(1);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('最近開いたファイルには積み直さない', async () => {
    await workspace.openHere('C:/work/b.md');
    pushRecent.mockClear();

    restoreSession(['C:/work/a.md', 'C:/work/b.md'], 1);

    expect(pushRecent).not.toHaveBeenCalled();
  });
});

describe('記録', () => {
  it('タブが増えると、並び順と表示中の位置を書く', async () => {
    stopWatch = watchSession();
    await workspace.openHere('C:/work/a.md');
    restoreSession(['C:/work/a.md', 'C:/work/b.md'], 0);
    flushSync();

    expect(setSession).toHaveBeenLastCalledWith(['C:/work/a.md', 'C:/work/b.md'], 0);
  });

  it('パスを持たないタブは覚えない', async () => {
    stopWatch = watchSession();
    await workspace.openHere('C:/work/a.md');
    flushSync();
    setSession.mockClear();

    workspace.openUntitled();
    flushSync();

    expect(workspace.tabs).toHaveLength(2);
    expect(setSession).not.toHaveBeenCalled();
  });

  it('同じ状態を二度書かない', async () => {
    stopWatch = watchSession();
    await workspace.openHere('C:/work/a.md');
    flushSync();
    const calls = setSession.mock.calls.length;

    flushSync();
    expect(setSession.mock.calls).toHaveLength(calls);
  });
});
