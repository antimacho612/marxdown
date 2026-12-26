// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { configureOpener, documentStore, setDirty, type StoredMeta } from '@/features/document';
import { initWindowRole, viewStore } from '@/features/view';
import type { MarkdownParser } from '@/markdown/parser';
import { getPlatform, type DocumentPayload, type Platform, type RecentEntry } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { recentHooks } from './opened';
import { workspace, type Tab } from './workspace.svelte';

let confirmDiscard: Mock<Platform['lifecycle']['confirmDiscard']>;

const disk = new Map<string, string>();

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

  stubPlatform({
    files: {
      readDocument: (path: string) =>
        disk.has(path) ? Promise.resolve(payload(path)) : Promise.reject({ kind: 'not-found', message: path }),
      pushRecent: (path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[]),
      removeRecent: () => Promise.resolve([] as RecentEntry[]),
      watchPath: () => Promise.resolve(),
      unwatchPath: () => Promise.resolve(),
    },
    lifecycle: { setDirty: () => Promise.resolve(), confirmDiscard: confirmDiscard },
  });

  documentStore.meta = null;
  documentStore.eolOverride = null;
  setDirty(false);
  workspace.reset();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...recentHooks() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('タブ 1 枚のとき', () => {
  it('開くと 1 枚だけ作られ、以降は開き直しても増えない', async () => {
    await workspace.openHere('C:/work/a.md');
    expect(workspace.tabs).toHaveLength(1);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');

    await workspace.openHere('C:/work/b.md');
    expect(workspace.tabs).toHaveLength(1);
    expect(workspace.active?.meta.path).toBe('C:/work/b.md');
  });

  it('最後の 1 枚を閉じると Welcome へ戻る', async () => {
    await workspace.openHere('C:/work/a.md');
    const id = workspace.activeId ?? 0;

    expect(await workspace.close(id)).toBe(true);
    expect(workspace.tabs).toHaveLength(0);
    expect(documentStore.meta).toBeNull();
    expect(document.querySelector('#mx-preview')?.textContent).toBe('');
  });
});

describe('本文の持ち方', () => {
  it('本文を画面へ伝わる状態に置かない (ADR-0005)', async () => {
    await workspace.openHere('C:/work/a.md');
    const active = workspace.active;

    // `$state` の項目は prototype の accessor になるため、自身のプロパティに `text` があればリアクティブではない。
    expect(Object.getOwnPropertyNames(active)).toContain('text');
    expect(active?.text).toBe('# a\n');
    expect(active?.meta).not.toHaveProperty('content');
  });

  it('ディスクと一致しているタブは、切り替えても本文を抱えない', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPayload(payload('C:/work/b.md'));

    expect(workspace.tabs.find((tab) => tab.id === first)?.text).toBeNull();
  });

  it('未保存の変更があるタブは本文を抱える', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    setDirty(true);

    await workspace.openPayload(payload('C:/work/b.md'));

    expect(workspace.tabs.find((tab) => tab.id === first)?.text).toBe('# a\n');
  });
});

describe('切り替え', () => {
  it('未保存の本文とダーティ状態を保ったまま戻れる', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    setDirty(true);

    await workspace.openPayload(payload('C:/work/b.md'));
    expect(documentStore.isDirty).toBe(false);

    expect(await workspace.activate(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
    expect(documentStore.isDirty).toBe(true);
    expect(workspace.active?.text).toBe('# a\n');
  });

  it('EOL の変換だけを指定したタブは、本文側のダーティを立てずに戻る', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    documentStore.eolOverride = 'crlf';

    await workspace.openPayload(payload('C:/work/b.md'));
    await workspace.activate(first);

    expect(documentStore.eolOverride).toBe('crlf');
    expect((workspace.active as Tab).isDirty).toBe(true);
    expect(workspace.active?.textDirty).toBe(false);
  });

  it('ディスクと一致しているタブは読み直す（背後の外部変更を拾う）', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPayload(payload('C:/work/b.md'));

    disk.set('C:/work/a.md', '# a changed\n');
    await workspace.activate(first);

    expect(documentStore.meta?.size).toBe('# a changed\n'.length);
  });

  it('切り替え元のタブを上書きしない', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPayload(payload('C:/work/b.md'));

    await workspace.activate(first);

    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
  });

  it('スクロール位置を覚えている', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    // NOTE: jsdom は要素の高さを持たないため、代入できるプロパティに差し替える。
    Object.defineProperty(preview, 'scrollTop', { value: 120, writable: true });

    await workspace.openPayload(payload('C:/work/b.md'));

    expect(workspace.tabs.find((tab) => tab.id === first)?.scrollTop).toBe(120);
  });
});

describe('閉じる', () => {
  it('表示中のタブを閉じると隣が表示される', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPayload(payload('C:/work/b.md'));
    const second = workspace.activeId ?? 0;

    expect(await workspace.close(second)).toBe(true);
    expect(workspace.tabs).toHaveLength(1);
    expect(workspace.activeId).toBe(first);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('表示していないタブを閉じても、表示中の文書は変わらない', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPayload(payload('C:/work/b.md'));

    expect(await workspace.close(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
  });
});

describe('入口', () => {
  it('パスから新しいタブを開く', async () => {
    await workspace.openHere('C:/work/a.md');

    expect(await workspace.openPath('C:/work/b.md')).toBe(true);
    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
  });

  it('既に開いているファイルは、そのタブへ切り替えるだけ', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');

    await workspace.openPath('C:/work/a.md');

    expect(workspace.tabs).toHaveLength(2);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');
  });

  it('正規化前のパスでも、読み込んだ結果が開いているファイルなら新しいタブを残さない', async () => {
    const platform = getPlatform();
    stubPlatform({ files: { readDocument: (path: string) => platform.files.readDocument(path.replace('/./', '/')) } });
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId;
    await workspace.openPath('C:/work/b.md');

    expect(await workspace.openPath('C:/work/./a.md')).toBe(true);

    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(workspace.activeId).toBe(first);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('開けなかったら枠を残さず、表示中のタブも変えない', async () => {
    await workspace.openHere('C:/work/a.md');

    expect(await workspace.openPath('C:/work/missing.md')).toBe(false);
    expect(workspace.tabs).toHaveLength(1);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');
    expect(workspace.active?.text).toBe('# a\n');
  });

  it('落とされた数だけタブを開く (F-OPEN-08)', async () => {
    disk.set('C:/work/c.md', '# c\n');

    await workspace.openPaths(['C:/work/a.md', 'C:/work/b.md', 'C:/work/c.md']);

    expect(workspace.tabs).toHaveLength(3);
    expect(documentStore.meta?.path).toBe('C:/work/c.md');
  });

  it('未保存でも、新しいタブへ開くときは確認しない', async () => {
    await workspace.openHere('C:/work/a.md');
    setDirty(true);

    await workspace.openPath('C:/work/b.md');

    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it('未保存のタブから離れるときも確認しない', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPath('C:/work/b.md');
    await workspace.activate(first);
    setDirty(true);

    await workspace.cycle(1);

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
  });
});

describe('Save As でパスが変わったとき', () => {
  it('切り替えて戻ると、保存後のファイルを開く', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;

    disk.set('C:/work/renamed.md', '# renamed\n');
    documentStore.meta = { ...(documentStore.meta as StoredMeta), path: 'C:/work/renamed.md' };

    await workspace.openPath('C:/work/b.md');
    await workspace.activate(first);

    expect(documentStore.meta?.path).toBe('C:/work/renamed.md');
  });
});

describe('キーからの操作', () => {
  it('次 / 前へ折り返して切り替える', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');

    await workspace.cycle(1);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');

    await workspace.cycle(-1);
    expect(workspace.active?.meta.path).toBe('C:/work/b.md');
  });

  it('n 番目を選ぶ。無ければ何もしない', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');

    expect(await workspace.selectAt(1)).toBe(true);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');
    expect(await workspace.selectAt(9)).toBe(false);
    expect(workspace.active?.meta.path).toBe('C:/work/a.md');
  });
});

describe('閉じる（続き）', () => {
  it('未保存のタブは確認してから閉じる', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    setDirty(true);

    await workspace.close(workspace.activeId ?? 0);

    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(workspace.tabs).toHaveLength(1);
  });

  it('取り消されたら閉じない', async () => {
    confirmDiscard.mockResolvedValue('cancel');
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    setDirty(true);

    expect(await workspace.close(workspace.activeId ?? 0)).toBe(false);
    expect(workspace.tabs).toHaveLength(2);
  });

  it('表示していない未保存のタブは、表示してから尋ねる', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    setDirty(true);
    await workspace.openPath('C:/work/b.md');

    await workspace.close(first);

    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md']);
  });

  it('閉じたタブを開き直せる (Ctrl+Shift+T)', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    await workspace.close(workspace.activeId ?? 0);

    expect(await workspace.reopenClosed()).toBe(true);
    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md', 'C:/work/b.md']);
    expect(await workspace.reopenClosed()).toBe(false);
  });
});

describe('スクロール位置の控え', () => {
  let preview: HTMLElement;

  beforeEach(() => {
    preview = document.querySelector('#mx-preview') as HTMLElement;
  });

  afterEach(() => {
    viewStore.mode = 'preview';
  });

  it('Edit のままタブを行き来しても、タブごとの位置を保つ', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.active;
    if (first === null) throw new Error('タブが無い');
    first.scrollTop = 120;
    viewStore.mode = 'edit';
    preview.scrollTop = 0;

    await workspace.openPath('C:/work/b.md');
    expect(workspace.active?.scrollTop).toBe(0);
    await workspace.activate(first.id);

    expect(first.scrollTop).toBe(120);
  });

  it('閉じたタブを開き直すと、閉じる直前の位置へ戻る', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    preview.scrollTop = 80;

    await workspace.close(workspace.activeId ?? 0);
    await workspace.reopenClosed();

    expect(preview.scrollTop).toBe(80);
  });
});

describe('並べ替え (F-NAV-02)', () => {
  async function threeTabs(): Promise<void> {
    disk.set('C:/work/c.md', '# c\n');
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    await workspace.openPath('C:/work/c.md');
  }

  it('指定した位置へ動かす', async () => {
    await threeTabs();
    const first = workspace.tabs[0]?.id ?? 0;

    expect(workspace.move(first, 2)).toBe(true);

    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md', 'C:/work/c.md', 'C:/work/a.md']);
  });

  it('表示中のタブは変わらない', async () => {
    await threeTabs();
    const active = workspace.activeId;

    workspace.move(workspace.tabs[2]?.id ?? 0, 0);

    expect(workspace.activeId).toBe(active);
    expect(documentStore.meta?.path).toBe('C:/work/c.md');
  });

  it('端は丸める。動かなければ false', async () => {
    await threeTabs();
    const first = workspace.tabs[0]?.id ?? 0;

    expect(workspace.move(first, 99)).toBe(true);
    expect(workspace.tabs.at(-1)?.meta.path).toBe('C:/work/a.md');
    expect(workspace.move(first, 2)).toBe(false);
  });
});

describe('外部で削除・リネームされたタブ', () => {
  it('切り替えようとしたら畳んで、表示中の文書はそのままにする', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    await workspace.openPath('C:/work/b.md');
    const second = workspace.activeId ?? 0;

    disk.delete('C:/work/a.md');

    expect(await workspace.activate(first)).toBe(false);
    expect(workspace.activeId).toBe(second);
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/b.md']);
    expect(workspace.active?.text).toBe('# b\n');
    expect(documentStore.notice?.level).toBe('error');
  });

  it('未保存のタブは読み直さないので、消えていても切り替えられる', async () => {
    await workspace.openHere('C:/work/a.md');
    const first = workspace.activeId ?? 0;
    setDirty(true);
    await workspace.openPath('C:/work/b.md');

    disk.delete('C:/work/a.md');

    expect(await workspace.activate(first)).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
    expect(documentStore.isDirty).toBe(true);
  });

  it('閉じた隣が開けなければ、さらに隣を試す', async () => {
    disk.set('C:/work/c.md', '# c\n');
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    await workspace.openPath('C:/work/c.md');

    disk.delete('C:/work/b.md');

    await workspace.close(workspace.activeId ?? 0);

    expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/work/a.md']);
    expect(workspace.activeId).toBe(workspace.tabs[0]?.id);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
  });

  it('どれも開けなければ Welcome へ戻す', async () => {
    await workspace.openHere('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');

    disk.delete('C:/work/a.md');

    await workspace.close(workspace.activeId ?? 0);

    expect(workspace.tabs).toHaveLength(0);
    expect(workspace.activeId).toBeNull();
    expect(documentStore.meta).toBeNull();
  });
});

describe('relocate（ファイルツリーでのリネーム・移動 / ADR-0020）', () => {
  const rename = (path: string): string | null => (path === 'C:/work/a.md' ? 'C:/work/renamed.md' : null);

  it('表示中のタブは文書のパスも付け替え、監視を新しいパスへ移す', async () => {
    const watched: string[] = [];
    stubPlatform({ files: { watchPath: (path: string) => (watched.push(path), Promise.resolve()) } });
    await workspace.openPath('C:/work/a.md');

    workspace.relocate(rename);

    expect(documentStore.meta?.path).toBe('C:/work/renamed.md');
    expect(workspace.tabs[0]?.meta.path).toBe('C:/work/renamed.md');
    expect(watched.at(-1)).toBe('C:/work/renamed.md');
  });

  it('未保存の変更はそのまま残る', async () => {
    await workspace.openPath('C:/work/a.md');
    setDirty(true);
    await workspace.openPath('C:/work/b.md');

    workspace.relocate(rename);

    const moved = workspace.tabs.find((tab) => tab.meta.path === 'C:/work/renamed.md');
    expect(moved).toBeDefined();
    expect(moved?.isDirty).toBe(true);
  });

  it('閉じたタブの記録も付け替える', async () => {
    disk.set('C:/work/renamed.md', '# renamed\n');
    await workspace.openPath('C:/work/a.md');
    await workspace.openPath('C:/work/b.md');
    const first = workspace.tabs[0];
    if (first) await workspace.close(first.id);

    workspace.relocate(rename);
    await workspace.reopenClosed();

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
    stubPlatform({
      lifecycle: {
        setDirty: (dirty: boolean) => {
          calls.push(`dirty:${dirty}`);
          return Promise.resolve();
        },
      },
      windows: {
        closeWindow: () => {
          calls.push('close');
          return Promise.resolve();
        },
      },
      files: {
        readDocument: (path: string) =>
          path === missing ? Promise.reject(new Error('missing')) : base.files.readDocument(path),
      },
    });
    initWindowRole({ role: 'satellite' });
  });

  afterEach(() => initWindowRole(null));

  it('未保存の内容を破棄すると、未保存の状態を解除してから窓を閉じる', async () => {
    confirmDiscard.mockResolvedValue('discard');
    await workspace.openUntitled();
    setDirty(true);

    await workspace.close(workspace.activeId ?? 0);

    expect(calls.slice(-2)).toEqual(['dirty:false', 'close']);
  });

  it('隣のタブを開けずに 0 枚になっても、窓を閉じる', async () => {
    await workspace.openPath('/a.md');
    await workspace.openPath('/b.md');
    missing = '/a.md';

    await workspace.close(workspace.activeId ?? 0);

    expect(workspace.tabs).toEqual([]);
    expect(calls.at(-1)).toBe('close');
  });
});
