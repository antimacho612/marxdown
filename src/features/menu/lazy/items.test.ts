// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { registerAppCommands } from '@/app/commands';
import { documentStore } from '@/features/document';
import { initWindowRole, viewStore } from '@/features/view';
import { recentStore } from '@/features/workspace';
import type { DocumentMeta } from '@/platform';

import { buildMenu, MENU_RECENT_SHOWN, type MenuAction, type MenuGroup, type MenuItem } from './items';

let uninstall: () => void = () => {};

const META: DocumentMeta = {
  path: 'C:\\Users\\me\\repos\\marxdown\\README.md',
  eol: 'lf',
  bom: false,
  encoding: 'utf8',
  mtimeMs: 0,
  size: 1024,
  readonly: false,
};

function ids(groups: MenuGroup[]): string[] {
  return groups.flatMap((g) => g.items.map((i) => i.id));
}

function group(groups: MenuGroup[], id: string): MenuGroup | undefined {
  return groups.find((g) => g.id === id);
}

function item(groups: MenuGroup[], id: string): MenuItem | undefined {
  return groups.flatMap((g) => g.items).find((i) => i.id === id);
}

function submenu(groups: MenuGroup[], id: string): MenuAction[] | undefined {
  const found = item(groups, id);
  return found?.kind === 'submenu' ? found.items : undefined;
}

function label(groups: MenuGroup[], itemId: string): string | undefined {
  return item(groups, itemId)?.label;
}

beforeEach(() => {
  initWindowRole({ role: 'main' });
  documentStore.meta = null;
  recentStore.entries = [];
  viewStore.mode = 'preview';
  viewStore.zoom = 1;
  uninstall = registerAppCommands();
});

afterEach(() => {
  uninstall();
});

describe('ハンバーガーメニューの項目', () => {
  it('ファイルを開いていないときは、押しても何も起きない項目を並べない', () => {
    const groups = buildMenu();

    expect(ids(groups)).toEqual(['open', 'open-folder', 'new', 'recent', 'palette', 'settings', 'help', 'quit']);
    expect(group(groups, 'view')).toBeUndefined();
    expect(group(groups, 'document')).toBeUndefined();
  });

  it('ファイルを開くと、その文書に対する操作が増える', () => {
    documentStore.meta = META;

    expect(ids(buildMenu())).toEqual([
      'open',
      'open-folder',
      'new',
      'recent',
      'save',
      'save-as',
      'export',
      'move-to-new-window',
      'mode',
      'split',
      'outline',
      'jump',
      'zoom',
      'reload',
      'search',
      'palette',
      'settings',
      'help',
      'quit',
    ]);
  });

  it('サテライトでは、ペインとファイルツリーの項目を並べない (F-OPEN-06)', () => {
    documentStore.meta = META;
    initWindowRole({ role: 'satellite' });

    const ids = new Set(buildMenu().flatMap((g) => g.items.map((i) => i.id)));

    expect(ids.has('open-folder')).toBe(false);
    expect(ids.has('outline')).toBe(false);
    expect(ids.has('save')).toBe(true);
    expect(ids.has('move-to-new-window')).toBe(true);
  });

  it('検索のラベルは、いま見ている面で変わる', () => {
    documentStore.meta = META;

    viewStore.mode = 'preview';
    expect(label(buildMenu(), 'search')).toBe('プレビュー内を検索');

    viewStore.mode = 'edit';
    expect(label(buildMenu(), 'search')).toBe('検索');
  });

  it('置換は Edit モードのときだけ並べる', () => {
    documentStore.meta = META;

    viewStore.mode = 'preview';
    expect(ids(buildMenu())).not.toContain('replace');

    viewStore.mode = 'edit';
    expect(ids(buildMenu())).toContain('replace');
  });

  it('履歴が空のときは、押せない項目の代わりに文を出す', () => {
    const recent = item(buildMenu(), 'recent');

    expect(recent?.kind).toBe('submenu');
    expect(recent?.kind === 'submenu' && recent.items).toEqual([]);
    expect(recent?.kind === 'submenu' && recent.empty).toBeTruthy();
  });

  it('書き出しの形式はサブメニューに並べる (F-VIEW-18)', () => {
    documentStore.meta = META;

    expect(submenu(buildMenu(), 'export')?.map((i) => i.id)).toEqual(['export-html', 'export-pdf']);
  });

  it('表示倍率は現在値つきの 1 行にまとめる (F-VIEW-11)', () => {
    documentStore.meta = META;
    viewStore.zoom = 1.25;

    const zoom = item(buildMenu(), 'zoom');

    expect(zoom?.kind).toBe('stepper');
    if (zoom?.kind !== 'stepper') return;
    expect(zoom.value).toBe('125%');
    expect([zoom.decrease.id, zoom.reset.id, zoom.increase.id]).toEqual(['zoom-out', 'zoom-reset', 'zoom-in']);
    expect(zoom.atMin).toBe(false);
    expect(zoom.atMax).toBe(false);
  });

  it('表示倍率が端に達すると、その側のボタンを無効として示す', () => {
    documentStore.meta = META;

    viewStore.zoom = 0.5;
    const min = item(buildMenu(), 'zoom');
    expect(min?.kind === 'stepper' && min.atMin).toBe(true);

    viewStore.zoom = 3;
    const max = item(buildMenu(), 'zoom');
    expect(max?.kind === 'stepper' && max.atMax).toBe(true);
  });

  it('最近開いたファイルは上限までしか並べない', () => {
    recentStore.entries = Array.from({ length: MENU_RECENT_SHOWN + 5 }, (_, i) => ({
      path: `C:\\notes\\note-${String(i)}.md`,
      openedAtMs: i,
    }));

    expect(submenu(buildMenu(), 'recent')).toHaveLength(MENU_RECENT_SHOWN);
  });

  it('最近開いたファイルは、名前とディレクトリに割って出す', () => {
    recentStore.entries = [{ path: META.path, openedAtMs: 0 }];

    const [entry] = submenu(buildMenu(), 'recent') ?? [];

    expect(entry?.label).toBe('README.md');
    expect(entry?.detail).toBe('C:\\Users\\me\\repos\\marxdown');
    expect(entry?.title).toBe(META.path);
  });

  it('ファイルを開いていてもいなくても、終了できる', () => {
    expect(ids(buildMenu())).toContain('quit');

    documentStore.meta = META;
    expect(ids(buildMenu())).toContain('quit');
  });

  it('項目の id が重複しない', () => {
    documentStore.meta = META;
    recentStore.entries = [{ path: META.path, openedAtMs: 0 }];

    const groups = buildMenu();
    const all = [...ids(groups), ...(submenu(groups, 'recent') ?? []), ...(submenu(groups, 'export') ?? [])].map((i) =>
      typeof i === 'string' ? i : i.id,
    );

    expect(new Set(all).size).toBe(all.length);
  });
});
