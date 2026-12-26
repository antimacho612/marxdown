// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { documentStore } from '@/features/document';
import { openPaletteLazily } from '@/features/palette';
import { Welcome } from '@/features/workspace';
import type * as Commands from '@/lib/commands';
import { commandKeys, editorCommandKeys, replaceCommandKeys, shortcutOf } from '@/lib/commands';
import { formatShortcut, setKeyProfile } from '@/lib/shortcuts';
import { install as installMacos } from '@/platform-ui/macos';

import { installCommands } from './commands';
import { buildMenu, type MenuAction } from './menu/lazy/items';
import { listedCommands } from './palette/lazy/catalog';

const run = vi.hoisted(() => vi.fn());

vi.mock('@/lib/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof Commands>()),
  runCommand: run,
}));

const META = {
  path: 'C:/a.md',
  eol: 'lf',
  bom: false,
  encoding: 'utf8',
  mtimeMs: 0,
  size: 0,
  readonly: false,
} as const;

let uninstall: () => void = () => {};

function press(shortcut: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const parts = shortcut.split('+');
  const event = new KeyboardEvent('keydown', {
    key: parts.at(-1) ?? '',
    ctrlKey: parts.includes('Ctrl'),
    shiftKey: parts.includes('Shift'),
    altKey: parts.includes('Alt'),
    cancelable: true,
    ...init,
  });
  globalThis.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  documentStore.meta = null;
  uninstall = installCommands();
  run.mockClear();
});

afterEach(() => {
  uninstall();
});

describe('コマンドの表とキー', () => {
  it('表に書いたキーを押すと、そのコマンドが動く', () => {
    expect(commandKeys().length).toBeGreaterThan(30);
    for (const { id, key, target } of commandKeys()) {
      press(key);
      expect(run, key).toHaveBeenLastCalledWith(id, target);
    }
    expect(run).toHaveBeenCalledTimes(commandKeys().length);
  });

  it('文書を開いていなくても、再読み込みのキーを押したときにブラウザーの既定の動作が起きない', () => {
    for (const key of ['F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+F5', 'Shift+F5']) {
      expect(press(key).defaultPrevented, key).toBe(true);
    }
  });

  it('パレットに出るキーは、押すとそのコマンドが動くキーと同じである', () => {
    documentStore.meta = META;
    const works = new Set([...commandKeys(), ...editorCommandKeys()].map(({ id, key }) => `${id} ${key}`));
    const shown = listedCommands().flatMap(({ id, shortcut }) => (shortcut === undefined ? [] : [`${id} ${shortcut}`]));
    expect(shown.length).toBeGreaterThan(15);
    expect(shown.filter((entry) => !works.has(entry))).toEqual([]);
  });

  it('メニューに出るキーは、パレットに出るキーと同じである', () => {
    documentStore.meta = META;
    const palette = new Map(listedCommands().map(({ label, shortcut }) => [label, shortcut]));
    const actions = buildMenu()
      .flatMap((group) => group.items)
      .filter((item): item is MenuAction => item.kind === 'action');
    expect(actions.length).toBeGreaterThan(8);
    for (const { label, shortcut } of actions) expect(shortcut, label).toBe(palette.get(label));
  });

  it('矢印キーは、矢印の記号で表示する', () => {
    expect(formatShortcut(shortcutOf('history.back') ?? '')).toBe('Alt+←');
    expect(formatShortcut(shortcutOf('history.forward') ?? '')).toBe('Alt+→');
  });

  it('Welcome に出るキーは、表に書いたキーと同じである', () => {
    const app = mount(Welcome, { target: document.body });
    const shown = [...document.querySelectorAll('.mx-welcome__action kbd')].map((element) => element.textContent);
    void unmount(app);
    expect(shown).toEqual(['Ctrl+O', 'Ctrl+Alt+O', 'Ctrl+N']);
  });

  it('番号でタブを選ぶキーは、押した番号をコマンドに渡す', () => {
    press('Ctrl+3');
    expect(run).toHaveBeenLastCalledWith('tab.select', '3');
  });
});

describe('macOS のキー', () => {
  beforeEach(() => {
    uninstall();
    installMacos();
    uninstall = installCommands();
  });

  afterEach(() => {
    replaceCommandKeys({});
    setKeyProfile(undefined);
  });

  it('付け替えたキーを押すとコマンドが動き、パレットにもそのキーが出る', () => {
    documentStore.meta = META;
    press('[', { code: 'BracketLeft', metaKey: true });
    expect(run).toHaveBeenLastCalledWith('history.back', undefined);
    press('ƒ', { code: 'KeyF', metaKey: true, altKey: true });
    expect(run).toHaveBeenLastCalledWith('find.replace', undefined);
    press('Tab', { code: 'Tab', ctrlKey: true });
    expect(run).toHaveBeenLastCalledWith('tab.next', undefined);

    expect(shortcutOf('find.replace')).toBe('Ctrl+Alt+F');
    expect(formatShortcut(shortcutOf('tab.previous') ?? '')).toBe('⌃+⇧+Tab');
  });

  it('付け替える前のキーは OS に渡し、コマンドを動かさない', () => {
    expect(press('h', { code: 'KeyH', metaKey: true }).defaultPrevented).toBe(false);
    expect(press('ArrowLeft', { code: 'ArrowLeft', altKey: true }).defaultPrevented).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('パレットの読み込みを待つ間の操作', () => {
  function held(): { load: () => Promise<() => void>; finish: () => void; open: ReturnType<typeof vi.fn> } {
    const open = vi.fn();
    let finish!: () => void;
    const loaded = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const load = async (): Promise<() => void> => {
      await loaded;
      return open;
    };
    return { load, finish, open };
  }

  it('パレットのキーを続けて 2 回押しても、パレットは 1 つだけ開く', async () => {
    const palette = held();
    const both = [openPaletteLazily(palette.load), openPaletteLazily(palette.load)];
    palette.finish();
    await Promise.all(both);
    expect(palette.open).toHaveBeenCalledTimes(1);
  });

  it('コマンドパレットを待つ間にクイックオープンのキーを押すと、最後に選んだほうだけが開く', async () => {
    const command = held();
    const quick = held();
    const both = [openPaletteLazily(command.load), openPaletteLazily(quick.load)];
    quick.finish();
    command.finish();
    await Promise.all(both);
    expect(quick.open).toHaveBeenCalledTimes(1);
    expect(command.open).not.toHaveBeenCalled();
  });
});
