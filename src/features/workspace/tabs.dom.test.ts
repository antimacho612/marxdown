// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureOpener, documentStore, openPath, setDirty, type StoredMeta } from '@/features/document';
import { initWindowRole } from '@/features/view';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, setPlatform, type DocumentPayload, type Platform, type RecentEntry } from '@/platform';

import { workspaceOpenerHooks } from './opened';
import {
  activateTab,
  closeTab,
  cycleTab,
  isTabDirty,
  moveTab,
  openInNewTab,
  openPathInNewTab,
  openPathsInTabs,
  openUntitledTab,
  relocateTabs,
  reopenClosedTab,
  resetTabs,
  selectTabAt,
  tabsStore,
  type Tab,
} from './tabs.svelte';

const original = getPlatform();

let confirmDiscard: ReturnType<typeof vi.fn>;

const disk = new Map<string, string>();

function payload(path: string): DocumentPayload {
  const content = disk.get(path) ?? `# ${path}\n`;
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

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);
  document.body.innerHTML = '<div id="mx-preview"></div>';

  confirmDiscard = vi.fn(() => Promise.resolve('discard' as const));

  disk.clear();
  disk.set('C:/work/a.md', '# a\n');
  disk.set('C:/work/b.md', '# b\n');

  setPlatform({
    ...original,
    readDocument: (path: string) =>
      disk.has(path) ? Promise.resolve(payload(path)) : Promise.reject({ kind: 'not-found', message: path }),
    pushRecent: (path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[]),
    removeRecent: () => Promise.resolve([] as RecentEntry[]),
    watchPath: () => Promise.resolve(),
    unwatchPath: () => Promise.resolve(),
    setDirty: () => Promise.resolve(),
    confirmDiscard: confirmDiscard,
  } as Platform);

  documentStore.meta = null;
  documentStore.eolOverride = null;
  setDirty(false);
  resetTabs();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...workspaceOpenerHooks() });
});

afterEach(() => {
  setPlatform(original);
  vi.unstubAllGlobals();
});

function tabKeys(tab: Tab): string[] {
  return Object.getOwnPropertyNames(tab);
}

describe('タブ 1 枚のとき', () => {
  it('開くと 1 枚だけ作られ、以降は開き直しても増えない', async () => {
    await openPath('C:/work/a.md');
    expect(tabsStore.tabs).toHaveLength(1);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');

    await openPath('C:/work/b.md');
    expect(tabsStore.tabs).toHaveLength(1);
    expect(tabsStore.active?.meta.path).toBe('C:/work/b.md');
  });

  it('最後の 1 枚を閉じると Welcome へ戻る', async () => {
    await openPath('C:/work/a.md');
    const id = tabsStore.activeId ?? 0;

    expect(await closeTab(id)).toBe(true);
    expect(tabsStore.tabs).toHaveLength(0);
    expect(documentStore.meta).toBeNull();
    expect(document.querySelector('#mx-preview')?.textContent).toBe('');
  });
});

describe('本文の持ち方', () => {
  it('アクティブなタブは本文を持たない (ADR-0005)', async () => {
    await openPath('C:/work/a.md');
    const active = tabsStore.active;

    expect(active?.text).toBeNull();
    expect(tabKeys(active as Tab).toSorted()).toEqual(['eolOverride', 'id', 'meta', 'scrollTop', 'text', 'textDirty']);
    expect(active?.meta).not.toHaveProperty('content');
  });

  it('ディスクと一致しているタブは、切り替えても本文を抱えない', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openInNewTab(payload('C:/work/b.md'));

    expect(tabsStore.tabs.find((tab) => tab.id === first)?.text).toBeNull();
  });

  it('未保存の変更があるタブは本文を抱える', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    setDirty(true);

    await openInNewTab(payload('C:/work/b.md'));

    expect(tabsStore.tabs.find((tab) => tab.id === first)?.text).toBe('# a\n');
  });
});

describe('切り替え', () => {
  it('未保存の本文とダーティ状態を保ったまま戻れる', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    setDirty(true);

    await openInNewTab(payload('C:/work/b.md'));
    expect(documentStore.isDirty).toBe(false);

    expect(await activateTab(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
    expect(documentStore.isDirty).toBe(true);
    expect(tabsStore.active?.text).toBeNull();
  });

  it('EOL の変換だけを指定したタブは、本文側のダーティを立てずに戻る', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    documentStore.eolOverride = 'crlf';

    await openInNewTab(payload('C:/work/b.md'));
    await activateTab(first);

    expect(documentStore.eolOverride).toBe('crlf');
    expect(isTabDirty(tabsStore.active as Tab)).toBe(true);
    expect(tabsStore.active?.textDirty).toBe(false);
  });

  it('ディスクと一致しているタブは読み直す（背後の外部変更を拾う）', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openInNewTab(payload('C:/work/b.md'));

    disk.set('C:/work/a.md', '# a changed\n');
    await activateTab(first);

    expect(documentStore.meta?.size).toBe('# a changed\n'.length);
  });

  it('切り替え元のタブを上書きしない', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openInNewTab(payload('C:/work/b.md'));

    await activateTab(first);

    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
  });

  it('スクロール位置を覚えている', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    // NOTE: jsdom は要素の高さを持たないため、代入できるプロパティに差し替える。
    Object.defineProperty(preview, 'scrollTop', { value: 120, writable: true });

    await openInNewTab(payload('C:/work/b.md'));

    expect(tabsStore.tabs.find((tab) => tab.id === first)?.scrollTop).toBe(120);
  });
});

describe('閉じる', () => {
  it('表示中のタブを閉じると隣が表示される', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openInNewTab(payload('C:/work/b.md'));
    const second = tabsStore.activeId ?? 0;

    expect(await closeTab(second)).toBe(true);
    expect(tabsStore.tabs).toHaveLength(1);
    expect(tabsStore.activeId).toBe(first);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('表示していないタブを閉じても、表示中の文書は変わらない', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openInNewTab(payload('C:/work/b.md'));

    expect(await closeTab(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
  });
});

describe('入口', () => {
  it('パスから新しいタブを開く', async () => {
    await openPath('C:/work/a.md');

    expect(await openPathInNewTab('C:/work/b.md')).toBe(true);
    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
  });

  it('既に開いているファイルは、そのタブへ切り替えるだけ', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');

    await openPathInNewTab('C:/work/a.md');

    expect(tabsStore.tabs).toHaveLength(2);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');
  });

  it('正規化前のパスでも、読み込んだ結果が開いているファイルなら新しいタブを残さない', async () => {
    const platform = getPlatform();
    setPlatform({
      ...platform,
      readDocument: (path: string) => platform.readDocument(path.replace('/./', '/')),
    } as Platform);
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId;
    await openPathInNewTab('C:/work/b.md');

    expect(await openPathInNewTab('C:/work/./a.md')).toBe(true);

    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(tabsStore.activeId).toBe(first);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('開けなかったら枠を残さず、表示中のタブも変えない', async () => {
    await openPath('C:/work/a.md');

    expect(await openPathInNewTab('C:/work/missing.md')).toBe(false);
    expect(tabsStore.tabs).toHaveLength(1);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');
    expect(tabsStore.active?.text).toBeNull();
  });

  it('落とされた数だけタブを開く (F-OPEN-08)', async () => {
    disk.set('C:/work/c.md', '# c\n');

    await openPathsInTabs(['C:/work/a.md', 'C:/work/b.md', 'C:/work/c.md']);

    expect(tabsStore.tabs).toHaveLength(3);
    expect(documentStore.meta?.path).toBe('C:/work/c.md');
  });

  it('未保存でも、新しいタブへ開くときは確認しない', async () => {
    await openPath('C:/work/a.md');
    setDirty(true);

    await openPathInNewTab('C:/work/b.md');

    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it('未保存のタブから離れるときも確認しない', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openPathInNewTab('C:/work/b.md');
    await activateTab(first);
    setDirty(true);

    await cycleTab(1);

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
  });
});

describe('Save As でパスが変わったとき', () => {
  it('切り替えて戻ると、保存後のファイルを開く', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;

    disk.set('C:/work/renamed.md', '# renamed\n');
    documentStore.meta = { ...(documentStore.meta as StoredMeta), path: 'C:/work/renamed.md' };

    await openPathInNewTab('C:/work/b.md');
    await activateTab(first);

    expect(documentStore.meta?.path).toBe('C:/work/renamed.md');
  });
});

describe('キーからの操作', () => {
  it('次 / 前へ折り返して切り替える', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');

    await cycleTab(1);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');

    await cycleTab(-1);
    expect(tabsStore.active?.meta.path).toBe('C:/work/b.md');
  });

  it('n 番目を選ぶ。無ければ何もしない', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');

    expect(await selectTabAt(1)).toBe(true);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');
    expect(await selectTabAt(9)).toBe(false);
    expect(tabsStore.active?.meta.path).toBe('C:/work/a.md');
  });
});

describe('閉じる（続き）', () => {
  it('未保存のタブは確認してから閉じる', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    setDirty(true);

    await closeTab(tabsStore.activeId ?? 0);

    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(tabsStore.tabs).toHaveLength(1);
  });

  it('取り消されたら閉じない', async () => {
    confirmDiscard.mockResolvedValue('cancel');
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    setDirty(true);

    expect(await closeTab(tabsStore.activeId ?? 0)).toBe(false);
    expect(tabsStore.tabs).toHaveLength(2);
  });

  it('表示していない未保存のタブは、表示してから尋ねる', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    setDirty(true);
    await openPathInNewTab('C:/work/b.md');

    await closeTab(first);

    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md']);
  });

  it('閉じたタブを開き直せる (Ctrl+Shift+T)', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    await closeTab(tabsStore.activeId ?? 0);

    expect(await reopenClosedTab()).toBe(true);
    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(await reopenClosedTab()).toBe(false);
  });
});

describe('並べ替え (F-NAV-02)', () => {
  async function threeTabs(): Promise<void> {
    disk.set('C:/work/c.md', '# c\n');
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    await openPathInNewTab('C:/work/c.md');
  }

  it('指定した位置へ動かす', async () => {
    await threeTabs();
    const first = tabsStore.tabs[0]?.id ?? 0;

    expect(moveTab(first, 2)).toBe(true);

    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md', 'C:/work/c.md', 'C:/work/a.md']);
  });

  it('表示中のタブは変わらない', async () => {
    await threeTabs();
    const active = tabsStore.activeId;

    moveTab(tabsStore.tabs[2]?.id ?? 0, 0);

    expect(tabsStore.activeId).toBe(active);
    expect(documentStore.meta?.path).toBe('C:/work/c.md');
  });

  it('端は丸める。動かなければ false', async () => {
    await threeTabs();
    const first = tabsStore.tabs[0]?.id ?? 0;

    expect(moveTab(first, 99)).toBe(true);
    expect(tabsStore.tabs.at(-1)?.meta.path).toBe('C:/work/a.md');
    expect(moveTab(first, 2)).toBe(false);
  });
});

describe('外部で削除・リネームされたタブ', () => {
  it('切り替えようとしたら畳んで、表示中の文書はそのままにする', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    await openPathInNewTab('C:/work/b.md');
    const second = tabsStore.activeId ?? 0;

    disk.delete('C:/work/a.md');

    expect(await activateTab(first)).toBe(false);
    expect(tabsStore.activeId).toBe(second);
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md']);
    expect(tabsStore.active?.text).toBeNull();
    expect(documentStore.notice?.level).toBe('error');
  });

  it('未保存のタブは読み直さないので、消えていても切り替えられる', async () => {
    await openPath('C:/work/a.md');
    const first = tabsStore.activeId ?? 0;
    setDirty(true);
    await openPathInNewTab('C:/work/b.md');

    disk.delete('C:/work/a.md');

    expect(await activateTab(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
    expect(documentStore.isDirty).toBe(true);
  });

  it('閉じた隣が開けなければ、さらに隣を試す', async () => {
    disk.set('C:/work/c.md', '# c\n');
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    await openPathInNewTab('C:/work/c.md');

    disk.delete('C:/work/b.md');

    await closeTab(tabsStore.activeId ?? 0);

    expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md']);
    expect(tabsStore.activeId).toBe(tabsStore.tabs[0]?.id);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('どれも開けなければ Welcome へ戻す', async () => {
    await openPath('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');

    disk.delete('C:/work/a.md');

    await closeTab(tabsStore.activeId ?? 0);

    expect(tabsStore.tabs).toHaveLength(0);
    expect(tabsStore.activeId).toBeNull();
    expect(documentStore.meta).toBeNull();
  });
});

describe('relocateTabs（ファイルツリーでのリネーム・移動 / ADR-0020）', () => {
  const rename = (path: string): string | null => (path === 'C:/work/a.md' ? 'C:/work/renamed.md' : null);

  it('表示中のタブは文書のパスも付け替え、監視を新しいパスへ移す', async () => {
    const watched: string[] = [];
    setPlatform({ ...getPlatform(), watchPath: (path: string) => (watched.push(path), Promise.resolve()) } as Platform);
    await openPathInNewTab('C:/work/a.md');

    relocateTabs(rename);

    expect(documentStore.meta?.path).toBe('C:/work/renamed.md');
    expect(tabsStore.tabs[0]?.meta.path).toBe('C:/work/renamed.md');
    expect(watched.at(-1)).toBe('C:/work/renamed.md');
  });

  it('未保存の変更はそのまま残る', async () => {
    await openPathInNewTab('C:/work/a.md');
    setDirty(true);
    await openPathInNewTab('C:/work/b.md');

    relocateTabs(rename);

    const moved = tabsStore.tabs.find((tab) => tab.meta.path === 'C:/work/renamed.md');
    expect(moved).toBeDefined();
    expect(moved && isTabDirty(moved)).toBe(true);
  });

  it('閉じたタブの記録も付け替える', async () => {
    disk.set('C:/work/renamed.md', '# renamed\n');
    await openPathInNewTab('C:/work/a.md');
    await openPathInNewTab('C:/work/b.md');
    const first = tabsStore.tabs[0];
    if (first) await closeTab(first.id);

    relocateTabs(rename);
    await reopenClosedTab();

    expect(documentStore.meta?.path).toBe('C:/work/renamed.md');
  });
});

describe('サテライトのタブが 0 枚になったとき', () => {
  let calls: string[];
  let missing: string | null;

  beforeEach(() => {
    calls = [];
    missing = null;
    const base = getPlatform();
    setPlatform({
      ...base,
      setDirty: (dirty: boolean) => {
        calls.push(`dirty:${dirty}`);
        return Promise.resolve();
      },
      closeWindow: () => {
        calls.push('close');
        return Promise.resolve();
      },
      readDocument: (path: string) =>
        path === missing ? Promise.reject(new Error('missing')) : base.readDocument(path),
    });
    initWindowRole({ role: 'satellite' });
  });

  afterEach(() => initWindowRole(null));

  it('未保存の内容を破棄すると、未保存の状態を解除してから窓を閉じる', async () => {
    confirmDiscard.mockResolvedValue('discard');
    await openUntitledTab();
    setDirty(true);

    await closeTab(tabsStore.activeId ?? 0);

    expect(calls[0]).toBe('dirty:true');
    expect(calls.slice(-2)).toEqual(['dirty:false', 'close']);
  });

  it('隣のタブを開けずに 0 枚になっても、窓を閉じる', async () => {
    await openPathInNewTab('/a.md');
    await openPathInNewTab('/b.md');
    missing = '/a.md';

    await closeTab(tabsStore.activeId ?? 0);

    expect(tabsStore.tabs).toEqual([]);
    expect(calls.at(-1)).toBe('close');
  });
});
