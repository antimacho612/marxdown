// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as editor from '@/features/editor';
import { settingsStore } from '@/features/settings';
import { getDocumentText, shown, workspace } from '@/features/workspace';
import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { statusMessage } from '@/lib/status-message.svelte';
import {
  DEFAULT_PANES,
  DEFAULT_SETTINGS,
  getPlatform,
  setPlatform,
  type Bootstrap,
  type DocumentPayload,
} from '@/platform';

import { stubPlatform } from '../../tests/platform';
import { closeAllTabs } from '../../tests/workspace';
import { createApp, type App } from './create-app';
import { beforePaint } from './startup/before-paint';

/** NOTE: Monaco の動的 import がテストの終了後に始まると、環境の破棄後のモジュール解決になり失敗する。 */
vi.mock('@/features/editor', async (importOriginal) => ({
  ...(await importOriginal<typeof editor>()),
  preloadEditor: () => Promise.resolve(),
}));

const BROKEN = { path: 'C:\\conf\\settings.json', message: 'expected `,`' };

function bootstrapWith(patch: Partial<Bootstrap>): Bootstrap {
  return {
    version: 1,
    platform: 'windows',
    role: 'main',
    transfer: null,
    document: null,
    documentError: null,
    mode: null,
    benchInput: false,
    trace: null,
    pendingPaths: [],
    session: [],
    sessionActive: 0,
    workspaceRoot: null,
    unknownArgs: [],
    recent: [],
    zoom: 1,
    split: 0.5,
    panes: DEFAULT_PANES,
    settings: DEFAULT_SETTINGS,
    settingsError: null,
    previewTheme: null,
    ...patch,
  };
}

let app: App | null = null;

async function start(renderShell = () => {}): Promise<void> {
  app = createApp(getPlatform());
  await app.start(renderShell);
}

function startWith(bootstrap: Bootstrap): void {
  stubPlatform({ lifecycle: { getBootstrap: () => bootstrap } });
}

beforeEach(async () => {
  document.body.replaceChildren();
  const preview = document.createElement('div');
  preview.id = 'mx-preview';
  document.body.append(preview);
  noticeStore.current = null;
  statusMessage.clear();
  await closeAllTabs();
  settingsStore.values = DEFAULT_SETTINGS;
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset['theme'];
});

afterEach(() => {
  app?.dispose();
  app = null;
});

function documentAt(path: string): DocumentPayload {
  return {
    path,
    content: `# ${path}
`,
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 1,
    size: 8,
    readonly: false,
  };
}

describe('2 枚目以降のタブ', () => {
  beforeEach(() => {
    stubPlatform({
      files: {
        readDocument: (path: string) => Promise.resolve({ ...documentAt(path), size: 8 }),
        pushRecent: () => Promise.resolve([]),
        watchPath: () => Promise.resolve(),
        unwatchPath: () => Promise.resolve(),
      },
      lifecycle: { setDirty: () => Promise.resolve(), setSession: () => Promise.resolve() },
    });
  });

  it('引数の 2 枚目以降がタブとして開く', async () => {
    const bootstrap = bootstrapWith({
      document: documentAt('C:/notes/a.md'),
      pendingPaths: ['C:/notes/b.md'],
    });
    startWith(bootstrap);

    await start();

    await vi.waitFor(() => {
      expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md']);
    });
  });

  it('前回のタブは並び順のまま開き直される', async () => {
    const bootstrap = bootstrapWith({
      document: documentAt('C:/notes/b.md'),
      session: ['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md'],
      sessionActive: 1,
    });
    startWith(bootstrap);

    await start();

    await vi.waitFor(() => {
      expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md']);
      expect(workspace.active?.meta.path).toBe('C:/notes/b.md');
    });
  });

  it('前回のタブを並べる途中の状態は保存しない', async () => {
    const session = ['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md'];
    const saved: string[][] = [];
    startWith(bootstrapWith({ document: documentAt('C:/notes/a.md'), session, sessionActive: 0 }));
    stubPlatform({
      lifecycle: {
        setSession: (paths) => {
          saved.push([...paths]);
          return Promise.resolve();
        },
      },
    });

    await start();

    await vi.waitFor(() => {
      expect(saved).not.toHaveLength(0);
    });
    expect(saved.filter((paths) => paths.length < session.length)).toEqual([]);
  });

  it.each([
    ['前回のタブ', { session: ['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md'], sessionActive: 0 }],
    ['引数の 2 枚目以降', { pendingPaths: ['C:/notes/b.md', 'C:/notes/c.md'] }],
  ])('起動の途中に届いたファイルは、%sを並べた後に表示される', async (_, patch) => {
    const bootstrap = bootstrapWith({ document: documentAt('C:/notes/a.md'), ...patch });
    stubPlatform({
      lifecycle: {
        getBootstrap: () => bootstrap,
        onOpenRequest: (handler) => {
          handler({ requestId: 1, paths: ['C:/notes/late.md'], mode: null, trace: false });
          return () => {};
        },
      },
    });

    await start();

    await vi.waitFor(() => {
      expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual([
        'C:/notes/a.md',
        'C:/notes/b.md',
        'C:/notes/c.md',
        'C:/notes/late.md',
      ]);
      expect(shown.session.meta?.path).toBe('C:/notes/late.md');
    });
  });

  it('起動の途中に届いた標準入力は、引数の 2 枚目以降を開いた後に表示される', async () => {
    const bootstrap = bootstrapWith({ document: documentAt('C:/notes/a.md'), pendingPaths: ['C:/notes/b.md'] });
    const transfers = new Map(
      ['one', 'two'].map((text, id) => [
        id,
        JSON.stringify({
          meta: { ...documentAt(''), path: null },
          text,
          dirty: false,
          eolOverride: null,
          scrollTop: 0,
        }),
      ]),
    );
    stubPlatform({
      lifecycle: { getBootstrap: () => bootstrap },
      windows: {
        takeTransfer: (id: number) => Promise.resolve(transfers.get(id) ?? null),
        onTabArrive: (handler) => {
          for (const transfer of transfers.keys()) handler({ paths: [], transfer });
          return () => {};
        },
      },
    });

    await start();

    await vi.waitFor(() => {
      expect(workspace.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md', null, null]);
      expect(getDocumentText()).toBe('two');
      expect(workspace.tabs[2]?.text).toBe('one');
    });
  });
});

describe('startup', () => {
  it('本文を開いても、settings.json が壊れている通知は残る', async () => {
    startWith(
      bootstrapWith({
        document: {
          path: 'C:\\notes\\a.md',
          content: '# hello\n',
          eol: 'lf',
          bom: false,
          encoding: 'utf8',
          mtimeMs: 1,
          size: 8,
          readonly: false,
        },
        settingsError: BROKEN,
      }),
    );

    await start();

    expect(noticeStore.current?.message).toBe(t.settings.broken);
  });

  it('本文を描くより前に、設定が見た目へ当たっている', async () => {
    const seen: (string | undefined)[] = [];
    startWith(
      bootstrapWith({
        settings: { ...DEFAULT_SETTINGS, theme: 'dark', 'preview.maxWidth': 80 },
      }),
    );

    await start(() => {
      seen.push(document.documentElement.dataset['theme']);
      seen.push(document.documentElement.style.getPropertyValue('--mx-content-width'));
    });

    expect(seen).toEqual(['dark', '80ch']);
  });

  it('本文を描くより前に、bootstrap の配色が当たっている', async () => {
    const seen: string[] = [];
    startWith(
      bootstrapWith({
        settings: { ...DEFAULT_SETTINGS, 'preview.theme': 'mine' },
        previewTheme: { id: 'mine', declarations: '--mx-color-bg: #101010;' },
      }),
    );

    await start(() => {
      seen.push(document.querySelector<HTMLStyleElement>('style#mx-preview-theme')?.textContent ?? '');
    });

    expect(seen[0]).toContain("[data-mx-theme='mine']");
    expect(seen[0]).toContain('--mx-color-bg: #101010;');
  });
});

describe('最初の文書', () => {
  it('本文が bootstrap に無ければ、読み込んでから表示する', async () => {
    startWith(bootstrapWith({ document: { ...documentAt('C:/notes/large.md'), content: null } }));
    stubPlatform({ files: { readDocument: (path) => Promise.resolve(documentAt(path)) } });

    await start();

    expect(shown.session.meta?.path).toBe('C:/notes/large.md');
    expect(getDocumentText()).toBe('# C:/notes/large.md\n');
  });

  it('本文を読み込めなくても、画面を表示して理由を通知し、`ready()` を呼ぶ', async () => {
    const renderShell = vi.fn();
    const ready = vi.fn(() => Promise.resolve());
    startWith(bootstrapWith({ document: { ...documentAt('C:/notes/gone.md'), content: null } }));
    stubPlatform({
      files: { readDocument: () => Promise.reject(new Error('gone')) },
      lifecycle: { ready },
    });

    await start(renderShell);

    expect(renderShell).toHaveBeenCalledOnce();
    expect(noticeStore.current?.level).toBe('error');
    expect(ready).toHaveBeenCalledOnce();
  });

  it('別のウィンドウから移したタブは、編集中の本文を未保存のまま表示する', async () => {
    startWith(bootstrapWith({ role: 'satellite', transfer: 7 }));
    stubPlatform({
      windows: {
        takeTransfer: (id) =>
          Promise.resolve(
            id === 7
              ? JSON.stringify({
                  meta: documentAt('C:/notes/moved.md'),
                  text: '編集中',
                  dirty: true,
                  eolOverride: null,
                  scrollTop: 0,
                })
              : null,
          ),
      },
    });

    await start();

    expect(shown.session.meta?.path).toBe('C:/notes/moved.md');
    expect(getDocumentText()).toBe('編集中');
    expect(shown.session.isDirty).toBe(true);
  });
});

describe('起動時の通知', () => {
  it('開けなかった理由は、settings.json が壊れている通知より優先する', async () => {
    startWith(
      bootstrapWith({
        documentError: { kind: 'binary', path: 'C:/notes/a.png', message: '' },
        settingsError: BROKEN,
      }),
    );

    await start();

    expect(noticeStore.current?.level).toBe('error');
    expect(noticeStore.current?.message).toContain('a.png');
    expect(noticeStore.current?.actions).not.toHaveLength(0);
  });

  it('知らない引数の通知は、本文を開いても残る', async () => {
    startWith(bootstrapWith({ document: documentAt('C:/notes/a.md'), unknownArgs: ['--foo'] }));

    await start();

    expect(noticeStore.current?.message).toBe(t.error.unknownArgs(['--foo']));
  });
});

describe('起動の 3 段', () => {
  it('描画の前の段は、IPC を呼ばない', () => {
    const calls: string[] = [];
    const recorded = <T extends object>(service: T, name: string): T =>
      new Proxy(service, {
        get: (target, key, receiver) => {
          calls.push(`${name}.${String(key)}`);
          return Reflect.get(target, key, receiver) as unknown;
        },
      });
    const { kind, ...services } = getPlatform();
    setPlatform({
      kind,
      ...(Object.fromEntries(
        Object.entries(services).map(([name, service]) => [name, recorded(service, name)]),
      ) as typeof services),
    });
    const stops: (() => void)[] = [];

    beforePaint(bootstrapWith({ document: documentAt('C:/notes/a.md'), workspaceRoot: 'C:/notes' }), (stop) =>
      stops.push(stop),
    );
    for (const stop of stops) stop();

    expect(calls).toEqual([]);
  });

  it('Rust 側の通知は、`ready()` の後に購読する', async () => {
    const order: string[] = [];
    const subscribe = (name: string) => () => {
      order.push(name);
      return () => {};
    };
    stubPlatform({
      files: { onFileChanged: subscribe('files') },
      settings: { onSettingsChanged: subscribe('settings') },
      lifecycle: {
        getBootstrap: () => bootstrapWith({}),
        onSaveAndQuit: subscribe('quit'),
        ready: () => {
          order.push('ready');
          return Promise.resolve();
        },
      },
    });

    await start(() => order.push('shell'));

    expect(order.slice(0, 2)).toEqual(['shell', 'ready']);
    expect(order.slice(2).toSorted()).toEqual(['files', 'quit', 'settings']);
  });

  it('本文を描いている間も、リンクのクリックでブラウザーの遷移が起きない', async () => {
    startWith(bootstrapWith({}));
    const link = document.createElement('a');
    link.href = '#section';
    document.querySelector('#mx-preview')?.append(link);
    let navigates: boolean | null = null;

    await start(() => {
      navigates = link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    expect(navigates).toBe(false);
  });

  it('残りのタブを開いている途中で破棄すると、後から始まる購読もすぐに外れる', async () => {
    const stopped = vi.fn();
    let finishReading: (payload: DocumentPayload) => void = () => {};
    const reading = new Promise<DocumentPayload>((resolve) => {
      finishReading = resolve;
    });
    startWith(bootstrapWith({ document: documentAt('C:/notes/a.md'), pendingPaths: ['C:/notes/b.md'] }));
    stubPlatform({
      files: { readDocument: () => reading },
      lifecycle: { onOpenRequest: () => stopped },
    });
    await start();

    app?.dispose();
    expect(stopped).not.toHaveBeenCalled();
    finishReading(documentAt('C:/notes/b.md'));

    await vi.waitFor(() => {
      expect(stopped).toHaveBeenCalledOnce();
    });
  });

  it('破棄すると、キーと購読が外れる', async () => {
    const stopped = vi.fn();
    startWith(bootstrapWith({}));
    stubPlatform({ files: { onFileChanged: () => stopped } });
    await start();
    const press = (): boolean =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: '\\', ctrlKey: true, bubbles: true, cancelable: true }),
      );
    expect(press()).toBe(false);

    app?.dispose();

    expect(stopped).toHaveBeenCalledOnce();
    expect(press()).toBe(true);
  });
});
