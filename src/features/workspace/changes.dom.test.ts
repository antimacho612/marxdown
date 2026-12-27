// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { settingsStore } from '@/features/settings';
import { viewStore } from '@/features/view';
import { DEFAULT_SETTINGS } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { closeAllTabs } from '../../../tests/workspace';
import { changeTracker } from './changes';
import { liveRender } from './live';
import { reloadCurrent } from './open';
import { shown } from './shown.svelte';
import { setDocumentText } from './text';
import { workspace } from './workspace.svelte';

const A = 'C:/work/a.md';
const B = 'C:/work/b.md';

const disk = new Map<string, string>();
let beforeRead: () => Promise<void> = () => Promise.resolve();

beforeEach(async () => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);
  document.body.innerHTML = '<div id="mx-preview"></div>';
  settingsStore.values = DEFAULT_SETTINGS;
  viewStore.mode = 'preview';
  beforeRead = () => Promise.resolve();
  disk.clear();
  stubPlatform({
    files: {
      readDocument: async (path) => {
        await beforeRead();
        const content = disk.get(path) ?? '';
        const size = content.length;
        return { path, content, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 1, size, readonly: false };
      },
      watchPath: () => Promise.resolve(),
      pushRecent: () => Promise.resolve([]),
    },
  });
  await closeAllTabs();
});

/** 段落を 1 文字ずつ書く。 */
function write(path: string, letters: string): void {
  disk.set(path, [...letters].join('\n\n'));
}

async function open(path: string, letters: string): Promise<void> {
  write(path, letters);
  await workspace.openPath(path);
  await settled();
}

async function changeOutside(letters: string): Promise<void> {
  write(A, letters);
  await reloadCurrent();
  await settled();
}

async function settled(): Promise<void> {
  await vi.waitFor(() =>
    expect(shown.session.seen.text).toBe(shown.session.text ?? disk.get(shown.session.meta!.path!)),
  );
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function marked(): string[] {
  return Array.from(document.querySelectorAll('[data-mx-changed]'), (element) =>
    element.classList.contains('mx-removed') ? '(削除)' : (element.textContent ?? ''),
  );
}

describe('外部の変更で読み直したとき', () => {
  it('変わったブロックに印を付け、か所の数を出す', async () => {
    await open(A, 'abcde');
    expect(marked()).toEqual([]);

    await changeOutside('aBce');

    expect(marked()).toEqual(['B', '(削除)']);
    expect(shown.session.changes?.count).toBe(2);
  });

  it('続けて変わったら、消すまで印を積み重ねる', async () => {
    await open(A, 'abcde');
    await changeOutside('aBcde');
    await changeOutside('aBcdE');
    expect(marked()).toEqual(['B', 'E']);
  });

  it('自分が編集して保存した箇所には、次に読み直しても印を付けない', async () => {
    await open(A, 'abcde');
    setDocumentText([...'aXcde'].join('\n\n'));

    await changeOutside('aXcdE');

    expect(marked()).toEqual(['E']);
  });

  it('Edit で編集した箇所にも、次に読み直したときに印を付けない', async () => {
    await open(A, 'abcde');
    await changeOutside('aBcde');
    viewStore.mode = 'edit';
    setDocumentText([...'xaBcde'].join('\n\n'));

    await changeOutside('xaBcdE');

    expect(marked()).toEqual(['B', 'E']);
  });

  it('印を付けた後に Split で編集しても、印は同じブロックに残る', async () => {
    await open(A, 'abcde');
    await changeOutside('abCde');
    viewStore.mode = 'split';

    setDocumentText([...'xyabCde'].join('\n\n'));
    await liveRender.renderNow();
    await settled();

    expect(marked()).toEqual(['C']);
  });

  it('文字コードを指定して開き直したときは印を付けない', async () => {
    await open(A, 'abc');
    write(A, 'xyz');
    await reloadCurrent({ encoding: 'shift-jis' });
    await settled();
    expect(shown.session.changes).toBeNull();
  });

  it('同じタブで別のファイルを開くと印が消える', async () => {
    await open(A, 'abc');
    await changeOutside('aBc');
    write(B, 'xyz');

    await workspace.openHere(B);
    await settled();

    expect(shown.session.changes).toBeNull();
    expect(marked()).toEqual([]);
  });

  it('印を消すと、次に変わったブロックだけに印が付く', async () => {
    await open(A, 'abc');
    await changeOutside('aBc');

    changeTracker.clear();
    expect(marked()).toEqual([]);

    await changeOutside('aBC');
    expect(marked()).toEqual(['C']);
  });

  it('設定が OFF なら印を付けない', async () => {
    settingsStore.values = { ...DEFAULT_SETTINGS, 'preview.highlightChanges': false };
    await open(A, 'abc');
    await changeOutside('aBc');
    expect(shown.session.changes).toBeNull();
    expect(marked()).toEqual([]);
  });

  it('続きのブロックが生の HTML に包まれていても、変わったブロックだけに印を付ける', async () => {
    const source = (text: string): string => `<details>\n<summary>s</summary>\n\n${text}\n\nrest\n\n</details>\n`;
    disk.set(A, source('a'));
    await workspace.openPath(A);
    await settled();

    disk.set(A, source('A'));
    await reloadCurrent();
    await settled();

    expect(marked()).toEqual(['A']);
  });

  it('変わった表の全体に印を付ける', async () => {
    const source = (cell: string): string => `before\n\n| h |\n| --- |\n| ${cell} |\n\nafter\n`;
    disk.set(A, source('a'));
    await workspace.openPath(A);
    await settled();

    disk.set(A, source('b'));
    await reloadCurrent();
    await settled();

    expect(document.querySelector('table')?.closest('[data-mx-changed]')).not.toBeNull();
  });
});

describe('表示していない間に変わったタブへ切り替えたとき', () => {
  it('最後に表示した内容から変わったブロックに印を付ける', async () => {
    await open(A, 'abc');
    await open(B, 'xyz');
    write(A, 'aBc');

    await workspace.selectAt(1);
    await settled();

    expect(marked()).toEqual(['B']);
  });

  it('変わっていなければ、前からある印を残す', async () => {
    await open(A, 'abc');
    await changeOutside('aBc');
    await open(B, 'xyz');
    expect(marked()).toEqual([]);

    await workspace.selectAt(1);
    await settled();

    expect(marked()).toEqual(['B']);
  });

  it('読み込みの途中で別のタブへ移っても、戻ったときに印が付く', async () => {
    await open(A, 'abc');
    await open(B, 'xyz');
    write(A, 'aBc');

    const leaving = workspace.selectAt(1);
    await vi.waitFor(() => expect(shown.session.meta?.path).toBe(A));
    await Promise.all([leaving, workspace.selectAt(2)]);
    await settled();
    expect(marked()).toEqual([]);

    await workspace.selectAt(1);
    await settled();
    expect(marked()).toEqual(['B']);
  });
});
