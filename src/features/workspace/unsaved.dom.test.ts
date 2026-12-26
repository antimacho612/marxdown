// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureOpener, setDirty, setDocumentText } from '@/features/document';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, setPlatform, type DocumentPayload, type Platform, type WriteRequest } from '@/platform';

import { workspaceOpenerHooks } from './opened';
import { activateTab, isTabDirty, openPathInNewTab, openUntitledTab, resetTabs, tabsStore } from './tabs.svelte';
import { saveThenCloseWindow, saveThenQuit, watchUnsaved } from './unsaved.svelte';

const original = getPlatform();

let calls: string[];
let disk: Map<string, string>;
let picked: string | null;
let failing: string | null;
let stopWatch: () => void;

function payload(path: string): DocumentPayload {
  const content = disk.get(path) ?? `disk ${path}`;
  return { path, content, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size: content.length, readonly: false };
}

function fakeParser(): MarkdownParser {
  return {
    parse: () =>
      Promise.resolve({
        id: 1,
        chunks: [],
        blocks: [],
        outline: [],
        frontMatter: null,
        frontMatterHtml: null,
        parseMs: 0.1,
        textStats: { chars: 0, words: 0, readingMinutes: 0 },
      }),
    dispose: () => {},
  };
}

function edit(text: string): void {
  setDocumentText(text);
  setDirty(true);
  flushSync();
}

function dirtyReports(): string[] {
  return calls.filter((call) => call.startsWith('dirty:'));
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  document.body.innerHTML = '<div id="mx-preview"></div>';
  resetTabs();
  calls = [];
  disk = new Map();
  picked = null;
  failing = null;

  setPlatform({
    ...original,
    readDocument: (path: string) => Promise.resolve(payload(path)),
    pushRecent: () => Promise.resolve([]),
    pickSavePath: () => Promise.resolve(picked),
    writeDocument: ({ path, content }: WriteRequest) => {
      if (path === failing) return Promise.reject(new Error('failed'));
      disk.set(path, content);
      return Promise.resolve({ status: 'saved', mtimeMs: 2, size: content.length });
    },
    setDirty: (dirty: boolean) => {
      calls.push(`dirty:${dirty}`);
      return Promise.resolve();
    },
    quitApp: () => {
      calls.push('quit');
      return Promise.resolve();
    },
    closeWindow: () => {
      calls.push('close');
      return Promise.resolve();
    },
  } as unknown as Platform);

  configureOpener({
    parser: fakeParser(),
    softBreak: () => false,
    syntax: () => ({}),
    frontMatter: () => 'hidden',
    marpThemes: () => [],
    ...workspaceOpenerHooks(),
  } as unknown as Parameters<typeof configureOpener>[0]);

  stopWatch = watchUnsaved();
});

afterEach(() => {
  stopWatch();
  setDirty(false);
  setPlatform(original);
  vi.unstubAllGlobals();
});

describe('未保存の通知', () => {
  it('変わり目だけを伝える', async () => {
    await openPathInNewTab('/a.md');
    edit('1');
    edit('2');
    expect(dirtyReports()).toEqual(['dirty:true']);

    setDirty(false);
    flushSync();
    expect(dirtyReports()).toEqual(['dirty:true', 'dirty:false']);
  });

  it('未保存のタブが背後に移っても、未保存のままである', async () => {
    await openUntitledTab();
    edit('hello');
    await openUntitledTab();
    flushSync();

    expect(tabsStore.tabs.map((tab) => isTabDirty(tab))).toEqual([true, false]);
    expect(dirtyReports().at(-1)).toBe('dirty:true');
  });
});

describe('保存して終了・保存して閉じる（N-REL-01）', () => {
  beforeEach(async () => {
    await openPathInNewTab('/a.md');
    edit('edit a');
    await openPathInNewTab('/b.md');
    edit('edit b');
    await openPathInNewTab('/c.md');
  });

  it('背後のタブも保存してから、終了する', async () => {
    await saveThenQuit();

    expect([...disk]).toEqual([
      ['/a.md', 'edit a'],
      ['/b.md', 'edit b'],
    ]);
    expect(calls.slice(-2)).toEqual(['dirty:false', 'quit']);
  });

  it('背後のタブも保存してから、ウィンドウを閉じる', async () => {
    await saveThenCloseWindow();

    expect(disk.size).toBe(2);
    expect(calls.slice(-2)).toEqual(['dirty:false', 'close']);
  });

  it('1 枚でも保存できなければ終了せず、そのタブを表示する', async () => {
    failing = '/b.md';

    await saveThenQuit();

    expect(calls).not.toContain('quit');
    expect(tabsStore.active?.meta.path).toBe('/b.md');
    expect(tabsStore.tabs.map((tab) => isTabDirty(tab))).toEqual([false, true, false]);
  });

  it('無題の文書の保存先を取り消したら終了しない', async () => {
    await openUntitledTab();
    edit('new');
    const untitled = tabsStore.activeId ?? 0;
    await activateTab(tabsStore.tabs[2]?.id ?? 0);

    await saveThenQuit();

    expect(calls).not.toContain('quit');
    expect(tabsStore.activeId).toBe(untitled);
  });
});
