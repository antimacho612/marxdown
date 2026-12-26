// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeStore } from '@/lib/notices.svelte';
import type { DocumentPayload } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { closeAllTabs } from '../../../tests/workspace';
import { reloadCurrent } from './open';
import { shown } from './shown.svelte';
import { workspace } from './workspace.svelte';

vi.mock('@/markdown/parser', () => import('../../../tests/parser'));

function payload(path: string): DocumentPayload {
  return {
    path,
    content: `# ${path}\n`,
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 1,
    size: 8,
    readonly: false,
  };
}

let container: HTMLElement;
let missing: Set<string>;

/** NOTE: jsdom はレイアウトを持たないため、書き込める値で差し替える。 */
function setScroll(top: number): void {
  container.scrollTop = top;
}

beforeEach(async () => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);

  missing = new Set();
  stubPlatform({
    files: {
      readDocument: (path: string) =>
        missing.has(path) ? Promise.reject({ kind: 'not-found', message: path }) : Promise.resolve(payload(path)),
      pushRecent: () => Promise.resolve([]),
      removeRecent: () => Promise.resolve([]),
      watchPath: () => Promise.resolve(),
    },
  });

  document.body.innerHTML = '<div id="mx-preview"></div>';
  container = document.querySelector('#mx-preview') as HTMLElement;
  let scrollTop = 0;
  Object.defineProperty(container, 'scrollTop', {
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });

  await closeAllTabs();
  shown.session.meta = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('戻る / 進む (F-NAV-07 / Alt+← / Alt+→)', () => {
  it('リンクで辿った先から元のファイルへ戻れる', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await workspace.goBack();

    expect(shown.session.meta?.path).toBe('a.md');
    expect(workspace.active?.history.canGoForward).toBe(true);

    await workspace.goForward();

    expect(shown.session.meta?.path).toBe('b.md');
  });

  it('読んでいた位置ごと戻る', async () => {
    await workspace.openHere('a.md');
    setScroll(1400);
    await workspace.openHere('b.md');

    expect(container.scrollTop).toBe(0);

    await workspace.goBack();

    expect(container.scrollTop).toBe(1400);
  });

  it('再読み込み（F5 / 外部変更）は履歴に積まない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await reloadCurrent();
    await reloadCurrent();

    await workspace.goBack();

    expect(shown.session.meta?.path).toBe('a.md');
    expect(workspace.active?.history.canGoBack).toBe(false);
  });

  it('履歴を辿る移動そのものは履歴に積まない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');

    await workspace.goBack();
    await workspace.goBack();

    expect(shown.session.meta?.path).toBe('a.md');
  });

  it('戻った先が消えていたら、押した回数と段数がずれない', async () => {
    await workspace.openHere('a.md');
    await workspace.openHere('b.md');
    await workspace.openHere('c.md');
    missing.add('b.md');

    await workspace.goBack();

    expect(shown.session.meta?.path).toBe('c.md');
    expect(noticeStore.current?.level).toBe('error');

    expect(workspace.active?.history.canGoBack).toBe(true);
  });
});
