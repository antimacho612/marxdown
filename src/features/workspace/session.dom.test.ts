// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { documentStore, setDirty } from '@/features/document';
import type { DocumentPayload, Platform, RecentEntry } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { closeAllTabs } from '../../../tests/workspace';
import { restoreSession, watchSession } from './session.svelte';
import { workspace } from './workspace.svelte';

vi.mock('@/markdown/parser', () => import('../../../tests/parser'));

let setSession: Mock<Platform['lifecycle']['setSession']>;
let pushRecent: Mock<Platform['files']['pushRecent']>;
let stopWatch: (() => void) | null = null;

function payload(path: string): DocumentPayload {
  const content = `# ${path}\n`;
  return { path, content, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size: content.length, readonly: false };
}

function tabPaths(): (string | null)[] {
  return workspace.tabs.map((tab) => tab.meta.path);
}

beforeEach(async () => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);
  document.body.innerHTML = '<div id="mx-preview"></div>';

  setSession = vi.fn(() => Promise.resolve());
  pushRecent = vi.fn((path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[]));

  stubPlatform({
    files: {
      readDocument: (path: string) => Promise.resolve(payload(path)),
      pushRecent,
      removeRecent: () => Promise.resolve([] as RecentEntry[]),
      watchPath: () => Promise.resolve(),
      unwatchPath: () => Promise.resolve(),
    },
    lifecycle: { setDirty: () => Promise.resolve(), setSession },
  });

  documentStore.meta = null;
  setDirty(false);
  await closeAllTabs();
});

afterEach(() => {
  stopWatch?.();
  stopWatch = null;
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
    stubPlatform({ files: { readDocument } });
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
