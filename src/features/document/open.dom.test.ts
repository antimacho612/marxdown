// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { previewSurface } from '@/features/preview';
import { recentHooks, recentStore, workspace } from '@/features/workspace';
import { t } from '@/i18n';
import type { MarkdownParser } from '@/markdown/parser';
import type { ParseResult } from '@/markdown/protocol';
import type { DocumentPayload, Platform, RecentEntry } from '@/platform';

import { stubPlatform, type PlatformStub } from '../../../tests/platform';
import { setDirty } from './dirty';
import { reloadCurrent } from './open';
import { configureOpener } from './opener';
import { documentStore } from './store.svelte';

function payload(path: string, content = '# hello\n\ntext\n'): DocumentPayload {
  return {
    path,
    content,
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 1,
    size: content.length,
    readonly: false,
  };
}

function fakeParser(): MarkdownParser {
  return {
    parse: (text) =>
      Promise.resolve({
        blocks: [`<p>${text.length}</p>`],
        outline: [{ level: 1, text: 'hello', slug: 'hello', line: 0 }],
        frontMatter: null,
        frontMatterHtml: null,
        parseMs: 0.5,
        textStats: { chars: text.length, words: 2, readingMinutes: 1 },
      }),
    dispose: () => {},
  };
}

interface Spies {
  readDocument: Mock<Platform['files']['readDocument']>;
  pushRecent: Mock<Platform['files']['pushRecent']>;
  removeRecent: Mock<Platform['files']['removeRecent']>;
  pickFile: Mock<Platform['files']['pickFile']>;
}

function install(overrides: PlatformStub = {}): Spies {
  const spies: Spies = {
    readDocument: vi.fn((path: string) => Promise.resolve(payload(path))),
    pushRecent: vi.fn((path: string) => Promise.resolve([{ path, openedAtMs: 1 }] as RecentEntry[])),
    removeRecent: vi.fn(() => Promise.resolve([] as RecentEntry[])),
    pickFile: vi.fn(() => Promise.resolve(null)),
  };
  stubPlatform({ files: spies });
  stubPlatform(overrides);
  return spies;
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);

  document.body.innerHTML = '<div id="mx-preview"></div>';
  documentStore.meta = null;
  documentStore.outline = [];
  documentStore.frontMatter = null;
  documentStore.stats = null;
  documentStore.notice = null;
  documentStore.statusMessage = null;
  setDirty(false);
  recentStore.entries = [];

  workspace.reset();
  configureOpener({ parser: fakeParser(), softBreak: () => false, syntax: () => [], ...recentHooks() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openHere', () => {
  it('読み込み → パース → 描画 → 派生状態の更新まで一度に進む', async () => {
    install();

    const outcome = await workspace.openHere('C:/work/a.md');

    expect(outcome).toBe(true);
    expect(documentStore.meta?.path).toBe('C:/work/a.md');
    expect(documentStore.outline).toHaveLength(1);
    expect(documentStore.stats?.blocks).toBe(1);
    expect(document.querySelector('#mx-preview')?.textContent).not.toBe('');
  });

  it('長い文書は、先頭を描画してから全体をパースする', async () => {
    const content = '## 見出し\n\n本文\n\n'.repeat(12_000);
    install({ files: { readDocument: vi.fn((path: string) => Promise.resolve({ ...payload(path), content })) } });
    const parse = vi.fn(fakeParser().parse);
    const painted: string[] = [];
    configureOpener({
      parser: {
        parse: (text, options) => {
          painted.push(document.querySelector('#mx-preview')?.textContent ?? '');
          return parse(text, options);
        },
        dispose: () => {},
      },
      softBreak: () => false,
      syntax: () => [],
      ...recentHooks(),
    });

    await workspace.openHere('C:/work/long.md');

    const [head = '', whole] = parse.mock.calls.map(([text]) => text);
    expect(whole).toBe(content);
    expect(content.startsWith(head)).toBe(true);
    expect(painted[1]).toBe(String(head.length));
    expect(document.querySelector('#mx-preview')?.textContent).toBe(String(content.length));
  });

  it('描画を待つ間の編集が先に描画されても、開く処理は最後まで進む', async () => {
    const spies = install();
    const render = vi.spyOn(previewSurface, 'render').mockResolvedValueOnce(null);

    expect(await workspace.openHere('C:/work/a.md')).toBe(true);

    render.mockRestore();
    expect(spies.pushRecent).toHaveBeenCalledWith('C:/work/a.md');
  });

  it('開いたファイルを最近開いたファイルに積む (F-OPEN-09)', async () => {
    const spies = install();

    await workspace.openHere('C:/work/a.md');

    expect(spies.pushRecent).toHaveBeenCalledWith('C:/work/a.md');
    expect(recentStore.entries[0]?.path).toBe('C:/work/a.md');
  });

  it('remember: false なら履歴に積まない', async () => {
    const spies = install();

    await workspace.openPayload(payload('C:/work/a.md'), { remember: false });

    expect(spies.pushRecent).not.toHaveBeenCalled();
  });

  it('前の通知は開いた時点で消える', async () => {
    install();
    documentStore.notice = { level: 'error', message: '前のエラー' };

    await workspace.openHere('C:/work/a.md');

    expect(documentStore.notice).toBeNull();
  });

  it('開けなかったら通知を出し、本文は差し替えない', async () => {
    install({ files: { readDocument: vi.fn(() => Promise.reject({ kind: 'permission-denied', message: 'x' })) } });

    const outcome = await workspace.openHere('C:/work/secret.md');

    expect(outcome).toBe(false);
    expect(documentStore.meta).toBeNull();
    expect(documentStore.notice?.level).toBe('error');
    expect(documentStore.notice?.message).toContain('C:/work/secret.md');
  });

  it('消えたファイルは履歴から外す（次の起動で同じ失敗を踏まないため）', async () => {
    const spies = install({
      files: { readDocument: vi.fn(() => Promise.reject({ kind: 'not-found', message: 'x' })) },
    });

    await workspace.openHere('C:/work/gone.md');

    expect(spies.removeRecent).toHaveBeenCalledWith('C:/work/gone.md');
  });

  it('バイナリは既定のアプリで開く逃げ道を出す（ツリーは Markdown 以外も並べる）', async () => {
    const openLocalFile = vi.fn(() => Promise.resolve());
    install({
      files: { readDocument: vi.fn(() => Promise.reject({ kind: 'binary', message: 'x' })) },
      shell: { openLocalFile },
    });

    await workspace.openHere('C:/work/photo.png');

    expect(documentStore.notice?.level).toBe('error');
    expect(documentStore.notice?.message).toBe(t.error.binary('C:/work/photo.png'));

    const actions = documentStore.notice?.actions ?? [];
    expect(actions.map((a) => a.label)).toEqual([t.link.open, t.link.reveal]);
    actions[0]?.run();
    expect(openLocalFile).toHaveBeenCalledWith('C:/work/photo.png');
  });

  it('読めなかっただけのファイルは履歴に残す', async () => {
    const spies = install({
      files: { readDocument: vi.fn(() => Promise.reject({ kind: 'permission-denied', message: 'x' })) },
    });

    await workspace.openHere('C:/work/locked.md');

    expect(spies.removeRecent).not.toHaveBeenCalled();
  });
});

describe('configureOpener', () => {
  it('シェル描画はパース送信の後、描画結果を待つ前に呼ばれる', async () => {
    install();
    const order: string[] = [];

    // lib は ES2023 なので Promise.withResolvers は使えない
    let resolveParse!: (r: ParseResult) => void;
    const parsed = new Promise<ParseResult>((resolve) => {
      resolveParse = resolve;
    });
    configureOpener({
      parser: {
        parse: () => {
          order.push('parse-posted');
          return parsed;
        },
        dispose: () => {},
      },
      softBreak: () => false,
      syntax: () => [],
      ...recentHooks(),
    });

    const opening = workspace.openPayload(payload('C:/work/a.md'), {
      betweenParseAndPaint: () => order.push('shell'),
    });

    expect(order).toEqual(['parse-posted', 'shell']);

    resolveParse({
      blocks: ['<p>x</p>'],
      outline: [],
      frontMatter: null,
      frontMatterHtml: null,
      parseMs: 0.1,
      textStats: { chars: 1, words: 1, readingMinutes: 1 },
    });
    await opening;

    expect(document.querySelector('#mx-preview')?.textContent).toBe('x');
  });
});

describe('openViaDialog', () => {
  it('選ばれたファイルを開く', async () => {
    const spies = install({ files: { pickFile: vi.fn(() => Promise.resolve('C:/work/picked.md')) } });

    await workspace.openViaDialog();

    expect(spies.readDocument).toHaveBeenCalledWith('C:/work/picked.md', undefined);
    expect(documentStore.meta?.path).toBe('C:/work/picked.md');
  });

  it('取り消しは失敗ではない。何も起きず、通知も出ない', async () => {
    const spies = install();

    const outcome = await workspace.openViaDialog();

    expect(outcome).toBe(false);
    expect(spies.readDocument).not.toHaveBeenCalled();
    expect(documentStore.notice).toBeNull();
  });
});

/** NOTE: jsdom はレイアウトを持たず、`scrollTop` の書き込みを観測できない。 */
function trackScrollTop(element: HTMLElement): number[] {
  const writes: number[] = [];
  Object.defineProperty(element, 'scrollTop', {
    configurable: true,
    get: () => writes.at(-1) ?? 0,
    set: (value: number) => {
      writes.push(value);
    },
  });
  return writes;
}

describe('reloadCurrent', () => {
  it('いま開いているファイルをディスクから読み直す', async () => {
    const spies = install();
    await workspace.openHere('C:/work/b.md');
    spies.readDocument.mockClear();
    spies.pushRecent.mockClear();

    const outcome = await reloadCurrent();

    expect(outcome).not.toBeNull();
    expect(spies.readDocument).toHaveBeenCalledWith('C:/work/b.md', undefined);
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
    expect(spies.pushRecent).not.toHaveBeenCalled();
  });

  it('スクロール位置を保つ（別のファイルを開く経路は先頭に戻す）', async () => {
    install();
    const container = document.querySelector<HTMLElement>('#mx-preview');
    if (!container) throw new Error('#mx-preview が無い');
    const writes = trackScrollTop(container);

    await workspace.openHere('C:/work/b.md');
    expect(writes.at(-1)).toBe(0);

    container.scrollTop = 400;
    await reloadCurrent();

    expect(writes.at(-1)).toBe(400);
  });

  it('再読み込みしたことをステータスバーで伝える（内容が同じでも画面は動かないため）', async () => {
    install();
    await workspace.openHere('C:/work/b.md');

    await reloadCurrent();

    expect(documentStore.statusMessage).toBe(t.open.reloaded);
  });

  it('何も開いていなければ何もしない', async () => {
    const spies = install();

    const outcome = await reloadCurrent();

    expect(outcome).toBeNull();
    expect(spies.readDocument).not.toHaveBeenCalled();
    expect(documentStore.notice).toBeNull();
  });

  it('エンコーディングを指定して読み直せる', async () => {
    const spies = install();
    await workspace.openHere('C:/work/b.md');
    spies.readDocument.mockClear();

    await reloadCurrent({ encoding: 'shift-jis' });

    expect(spies.readDocument).toHaveBeenCalledWith('C:/work/b.md', 'shift-jis');
  });

  it('読み直せなくなっていたら通知を出し、本文はそのまま残す', async () => {
    install();
    await workspace.openHere('C:/work/b.md');
    install({ files: { readDocument: vi.fn(() => Promise.reject({ kind: 'not-found', message: 'no such file' })) } });

    const outcome = await reloadCurrent();

    expect(outcome).toBeNull();
    expect(documentStore.notice?.level).toBe('error');
    expect(documentStore.meta?.path).toBe('C:/work/b.md');
  });
});

describe('未保存の変更があるとき', () => {
  it('キャンセルされたら、読み込みにも行かない', async () => {
    const spies = install({ lifecycle: { confirmDiscard: () => Promise.resolve('cancel' as const) } });
    await workspace.openPayload(payload('C:/notes/b.md'));
    setDirty(true);

    expect(await workspace.openHere('C:/notes/a.md')).toBe(false);
    expect(spies.readDocument).not.toHaveBeenCalled();
  });

  it('「保存しない」なら、そのまま開く', async () => {
    const spies = install({ lifecycle: { confirmDiscard: () => Promise.resolve('discard' as const) } });
    await workspace.openPayload(payload('C:/notes/b.md'));
    setDirty(true);

    expect(await workspace.openHere('C:/notes/a.md')).toBe(true);
    expect(spies.readDocument).toHaveBeenCalledOnce();
    expect(documentStore.isDirty).toBe(false);
  });

  it('ダーティでなければ尋ねない', async () => {
    const confirmDiscard = vi.fn(() => Promise.resolve('cancel' as const));
    install({ lifecycle: { confirmDiscard } });
    await workspace.openPayload(payload('C:/notes/b.md'));

    await workspace.openHere('C:/notes/a.md');

    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it('再読み込み（F5）でも確認する', async () => {
    install({ lifecycle: { confirmDiscard: () => Promise.resolve('cancel' as const) } });
    await workspace.openHere('C:/notes/a.md');
    setDirty(true);

    const spies = install({ lifecycle: { confirmDiscard: () => Promise.resolve('cancel' as const) } });
    await reloadCurrent();

    expect(spies.readDocument).not.toHaveBeenCalled();
  });
});
