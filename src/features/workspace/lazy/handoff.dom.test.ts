// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { configureOpener, documentStore, setDirty } from '@/features/document';
import type { MarkdownParser } from '@/markdown/parser';
import type { DocumentPayload, Platform, RecentEntry } from '@/platform';

import { stubPlatform } from '../../../../tests/platform';
import type { TabTransfer } from '../new-window';
import { recentHooks } from '../opened';
import { workspace, type Tab } from '../workspace.svelte';
import { dropOutside, moveTabToWindow, receiveTab, returnToWindow, trackOutside } from './handoff';

const disk = new Map<string, string>();

const box = new Map<number, string>();

let calls: string[];

let sendTabToWindow: Mock<Platform['windows']['sendTabToWindow']>;

function payload(path: string): DocumentPayload {
  const content = disk.get(path) ?? `# ${path}\n`;
  return { path, content, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size: content.length, readonly: false };
}

function fakeParser(): MarkdownParser {
  return {
    parse: (text) =>
      Promise.resolve({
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

function transferOf(path: string | null, text: string, dirty: boolean): TabTransfer {
  return {
    meta: { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size: text.length, readonly: false },
    text,
    dirty,
    eolOverride: null,
    scrollTop: 120,
  };
}

function paths(): (string | null)[] {
  return workspace.tabs.map((tab: Tab) => tab.meta.path);
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  document.body.innerHTML = '<div id="mx-preview"></div>';

  disk.clear();
  disk.set('C:/work/a.md', '# a\n');
  disk.set('C:/work/b.md', '# b\n');
  box.clear();
  calls = [];
  sendTabToWindow = vi.fn(() => Promise.resolve());

  let nextTransfer = 1;
  stubPlatform({
    files: {
      readDocument: (path: string) =>
        disk.has(path) ? Promise.resolve(payload(path)) : Promise.reject({ kind: 'not-found', message: path }),
      pushRecent: (path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[]),
      removeRecent: () => Promise.resolve([] as RecentEntry[]),
      watchPath: () => Promise.resolve(),
      unwatchPath: () => Promise.resolve(),
    },
    lifecycle: { setDirty: () => Promise.resolve() },
    windows: {
      stashTransfer: (json: string) => {
        const id = nextTransfer++;
        box.set(id, json);
        return Promise.resolve(id);
      },
      takeTransfer: (id: number) => {
        const json = box.get(id) ?? null;
        box.delete(id);
        return Promise.resolve(json);
      },
      sendTabToWindow,
      beginTabDrag: (ghost) => {
        calls.push(`begin:${ghost.label}`);
        return Promise.resolve();
      },
      moveTabDrag: () => {
        calls.push('move');
        return Promise.resolve();
      },
      endTabDrag: () => {
        calls.push('end');
        return Promise.resolve('main');
      },
    },
  });

  documentStore.meta = null;
  documentStore.eolOverride = null;
  documentStore.notice = null;
  setDirty(false);
  workspace.reset();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...recentHooks() });
});

afterEach(async () => {
  await dropOutside();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('既にあるウィンドウへ移す', () => {
  it('ディスクと一致しているタブはパスだけを渡し、渡せたら閉じる', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPayload(payload('C:/work/b.md'));
    const id = workspace.activeId ?? 0;

    expect(await moveTabToWindow(id, 'main')).toBe(true);

    expect(sendTabToWindow).toHaveBeenCalledWith('main', { paths: ['C:/work/b.md'] });
    expect(paths()).toEqual(['C:/work/a.md']);
  });

  it('未保存のタブは本文ごと受け渡し箱へ預ける', async () => {
    await workspace.openHere('C:/work/a.md');
    setDirty(true);
    const id = workspace.activeId ?? 0;

    expect(await moveTabToWindow(id, 'main')).toBe(true);

    const [[, handoff]] = sendTabToWindow.mock.calls as [[string, { transfer: number }]];
    const stored = JSON.parse(box.get(handoff.transfer) ?? 'null') as TabTransfer;
    expect(stored.text).toBe('# a\n');
    expect(stored.dirty).toBe(true);
  });

  it('表示中のタブで選んだ改行コードも渡す', async () => {
    await workspace.openHere('C:/work/a.md');
    documentStore.eolOverride = 'crlf';

    expect(await moveTabToWindow(workspace.activeId ?? 0, 'main')).toBe(true);

    const [[, handoff]] = sendTabToWindow.mock.calls as [[string, { transfer: number }]];
    const stored = JSON.parse(box.get(handoff.transfer) ?? 'null') as TabTransfer;
    expect(stored.eolOverride).toBe('crlf');
  });

  it('最後に切り替えた時点ではなく、今のスクロール位置を渡す', async () => {
    await workspace.openHere('C:/work/a.md');
    setDirty(true);
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    if (preview !== null) preview.scrollTop = 240;

    await moveTabToWindow(workspace.activeId ?? 0, 'main');

    const [[, handoff]] = sendTabToWindow.mock.calls as [[string, { transfer: number }]];
    expect((JSON.parse(box.get(handoff.transfer) ?? 'null') as TabTransfer).scrollTop).toBe(240);
  });

  it('渡している間に編集したタブは、編集が失われないよう閉じずに残す (N-REL-01)', async () => {
    await workspace.openHere('C:/work/a.md');
    sendTabToWindow.mockImplementation(() => {
      setDirty(true);
      return Promise.resolve();
    });

    await moveTabToWindow(workspace.activeId ?? 0, 'main');

    expect(paths()).toEqual(['C:/work/a.md']);
    expect(documentStore.isDirty).toBe(true);
  });

  it('渡す先が無ければタブを閉じず、通知を出す', async () => {
    sendTabToWindow.mockRejectedValue({ kind: 'not-found', message: 'main' });
    await workspace.openHere('C:/work/a.md');
    const id = workspace.activeId ?? 0;

    expect(await moveTabToWindow(id, 'main')).toBe(false);

    expect(paths()).toEqual(['C:/work/a.md']);
    expect(documentStore.notice?.level).toBe('error');
  });
});

describe('移されてきたタブを受け取る', () => {
  it('パスで届いたタブは末尾に加わる', async () => {
    await workspace.openHere('C:/work/a.md');

    expect(await receiveTab({ paths: ['C:/work/b.md'], transfer: null })).toBe(true);

    expect(paths()).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(workspace.active && workspace.active.meta.path).toBe('C:/work/b.md');
  });

  it('本文で届いたタブは、未保存の状態とスクロール位置を保ったまま加わる', async () => {
    await workspace.openHere('C:/work/a.md');
    box.set(7, JSON.stringify(transferOf('C:/work/b.md', '# b edited\n', true)));

    expect(await receiveTab({ paths: [], transfer: 7 })).toBe(true);

    expect(paths()).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(documentStore.isDirty).toBe(true);
    expect(workspace.active?.scrollTop).toBe(120);
  });

  it('同じファイルのタブが未保存でなければ、移ってきたほうだけを残す', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPayload(payload('C:/work/b.md'));
    box.set(7, JSON.stringify(transferOf('C:/work/a.md', '# a edited\n', true)));

    expect(await receiveTab({ paths: [], transfer: 7 })).toBe(true);

    expect(paths()).toEqual(['C:/work/b.md', 'C:/work/a.md']);
    expect(documentStore.isDirty).toBe(true);
  });

  it('同じファイルのタブにも未保存の変更があれば、どちらも捨てずに並べる', async () => {
    await workspace.openHere('C:/work/a.md');
    setDirty(true);
    box.set(7, JSON.stringify(transferOf('C:/work/a.md', '# a elsewhere\n', true)));

    expect(await receiveTab({ paths: [], transfer: 7 })).toBe(true);

    expect(paths()).toEqual(['C:/work/a.md', 'C:/work/a.md']);
    expect(workspace.tabs.every((tab) => tab.isDirty)).toBe(true);
  });

  it('受け渡し箱から取れなければ何も増えない', async () => {
    await workspace.openHere('C:/work/a.md');

    expect(await receiveTab({ paths: [], transfer: 99 })).toBe(false);

    expect(paths()).toEqual(['C:/work/a.md']);
  });
});

describe('窓の外へ引き出している間', () => {
  it('最初の 1 回で表示を出し、以後は追従させ、離すと消して落とした先を返す', async () => {
    trackOutside({ name: 'a.md', dirty: true });
    trackOutside({ name: 'a.md', dirty: true });

    expect(await dropOutside()).toBe('main');
    expect(calls).toEqual(['begin:a.md ●', 'move', 'end']);
  });

  it('窓の中へ戻ると表示を消し、もう一度出ると出し直す', async () => {
    trackOutside({ name: 'a.md', dirty: false });
    returnToWindow();
    trackOutside({ name: 'a.md', dirty: false });
    await dropOutside();

    expect(calls).toEqual(['begin:a.md', 'end', 'begin:a.md', 'end']);
  });

  it('追従の指示は前の指示が返るまで積み上げず、返った後に 1 回だけ追いつく', async () => {
    trackOutside({ name: 'a.md', dirty: false });
    for (let i = 0; i < 5; i++) trackOutside({ name: 'a.md', dirty: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await dropOutside();

    expect(calls).toEqual(['begin:a.md', 'move', 'move', 'end']);
  });

  it('離した後は、送っている最中の追従があっても追いかけない', async () => {
    trackOutside({ name: 'a.md', dirty: false });
    for (let i = 0; i < 5; i++) trackOutside({ name: 'a.md', dirty: false });
    await dropOutside();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(calls).toEqual(['begin:a.md', 'move', 'end']);
  });
});
