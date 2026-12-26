// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { documentStore, getDocumentText } from '@/features/document';
import type * as editor from '@/features/editor';
import { settingsStore } from '@/features/settings';
import { resetTabs, tabsStore } from '@/features/workspace';
import { t } from '@/i18n';
import { resetCommands } from '@/lib/commands';
import { resetShortcuts } from '@/lib/shortcuts';
import { DEFAULT_PANES, DEFAULT_SETTINGS, getPlatform, setPlatform, type Bootstrap, type Platform } from '@/platform';

import { startup } from './bootstrap';

/** NOTE: Monaco の動的 import がテストの終了後に始まると、環境の破棄後のモジュール解決になり失敗する。 */
vi.mock('@/features/editor', async (importOriginal) => ({
  ...(await importOriginal<typeof editor>()),
  preloadEditor: () => Promise.resolve(),
}));

vi.mock('@/markdown/parser', () => ({
  createParser: () => ({
    parse: (text: string) =>
      Promise.resolve({
        id: 1,
        chunks: [`<p>${String(text.length)}</p>`],
        blocks: [`<p>${String(text.length)}</p>`],
        outline: [],
        frontMatter: null,
        frontMatterHtml: null,
        parseMs: 0.1,
        textStats: { chars: text.length, words: 1, readingMinutes: 1 },
      }),
    dispose: () => {},
  }),
}));

const original = getPlatform();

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

function stubPlatform(bootstrap: Bootstrap): void {
  setPlatform({ ...original, getBootstrap: () => bootstrap } as Platform);
}

beforeEach(() => {
  document.body.replaceChildren();
  const preview = document.createElement('div');
  preview.id = 'mx-preview';
  document.body.append(preview);
  documentStore.notice = null;
  documentStore.statusMessage = null;
  resetTabs();
  settingsStore.values = DEFAULT_SETTINGS;
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset['theme'];
});

afterEach(() => {
  resetShortcuts();
  resetCommands();
  setPlatform(original);
});

function documentAt(path: string): NonNullable<Bootstrap['document']> {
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
    setPlatform({
      ...original,
      readDocument: (path: string) => Promise.resolve({ ...documentAt(path), size: 8 }),
      pushRecent: () => Promise.resolve([]),
      watchPath: () => Promise.resolve(),
      unwatchPath: () => Promise.resolve(),
      setDirty: () => Promise.resolve(),
      setSession: () => Promise.resolve(),
    } as Platform);
  });

  it('引数の 2 枚目以降がタブとして開く', async () => {
    const bootstrap = bootstrapWith({
      document: documentAt('C:/notes/a.md'),
      pendingPaths: ['C:/notes/b.md'],
    });
    setPlatform({ ...getPlatform(), getBootstrap: () => bootstrap } as Platform);

    await startup(() => {});

    await vi.waitFor(() => {
      expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md']);
    });
  });

  it('前回のタブは並び順のまま開き直される', async () => {
    const bootstrap = bootstrapWith({
      document: documentAt('C:/notes/b.md'),
      session: ['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md'],
      sessionActive: 1,
    });
    setPlatform({ ...getPlatform(), getBootstrap: () => bootstrap } as Platform);

    await startup(() => {});

    await vi.waitFor(() => {
      expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md']);
      expect(tabsStore.active?.meta.path).toBe('C:/notes/b.md');
    });
  });

  it.each([
    ['前回のタブ', { session: ['C:/notes/a.md', 'C:/notes/b.md', 'C:/notes/c.md'], sessionActive: 0 }],
    ['引数の 2 枚目以降', { pendingPaths: ['C:/notes/b.md', 'C:/notes/c.md'] }],
  ])('起動の途中に届いたファイルは、%sを並べた後に表示される', async (_, patch) => {
    const bootstrap = bootstrapWith({ document: documentAt('C:/notes/a.md'), ...patch });
    setPlatform({
      ...getPlatform(),
      getBootstrap: () => bootstrap,
      onOpenRequest: (handler) => {
        handler({ requestId: 1, paths: ['C:/notes/late.md'], mode: null, trace: false });
        return () => {};
      },
    } as Platform);

    await startup(() => {});

    await vi.waitFor(() => {
      expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual([
        'C:/notes/a.md',
        'C:/notes/b.md',
        'C:/notes/c.md',
        'C:/notes/late.md',
      ]);
      expect(documentStore.meta?.path).toBe('C:/notes/late.md');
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
    setPlatform({
      ...getPlatform(),
      getBootstrap: () => bootstrap,
      takeTransfer: (id: number) => Promise.resolve(transfers.get(id) ?? null),
      onTabArrive: (handler) => {
        for (const transfer of transfers.keys()) handler({ paths: [], transfer });
        return () => {};
      },
    } as Platform);

    await startup(() => {});

    await vi.waitFor(() => {
      expect(tabsStore.tabs.map((tab) => tab.meta.path)).toEqual(['C:/notes/a.md', 'C:/notes/b.md', null, null]);
      expect(getDocumentText()).toBe('two');
      expect(tabsStore.tabs[2]?.text).toBe('one');
    });
  });
});

describe('startup', () => {
  it('本文を開いても、settings.json が壊れている通知は残る', async () => {
    stubPlatform(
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

    await startup(() => {});

    expect(documentStore.notice?.message).toBe(t.settings.broken);
  });

  it('本文を描くより前に、設定が見た目へ当たっている', async () => {
    const seen: (string | undefined)[] = [];
    stubPlatform(
      bootstrapWith({
        settings: { ...DEFAULT_SETTINGS, theme: 'dark', 'preview.maxWidth': 80 },
      }),
    );

    await startup(() => {
      seen.push(document.documentElement.dataset['theme']);
      seen.push(document.documentElement.style.getPropertyValue('--mx-content-width'));
    });

    expect(seen).toEqual(['dark', '80ch']);
  });

  it('本文を描くより前に、bootstrap の配色が当たっている', async () => {
    const seen: string[] = [];
    stubPlatform(
      bootstrapWith({
        settings: { ...DEFAULT_SETTINGS, 'preview.theme': 'mine' },
        previewTheme: { id: 'mine', declarations: '--mx-color-bg: #101010;' },
      }),
    );

    await startup(() => {
      seen.push(document.querySelector<HTMLStyleElement>('style#mx-preview-theme')?.textContent ?? '');
    });

    expect(seen[0]).toContain("[data-mx-theme='mine']");
    expect(seen[0]).toContain('--mx-color-bg: #101010;');
  });
});
