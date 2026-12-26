// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeStore } from '@/lib/notices.svelte';
import { statusMessage } from '@/lib/status-message.svelte';

import { stubPlatform } from '../../../tests/platform';
import { closeAllTabs } from '../../../tests/workspace';
import { recentStore } from './recent.svelte';
import { workspace } from './workspace.svelte';

vi.mock('@/markdown/parser', () => import('../../../tests/parser'));

const { shown } = await import('./shown.svelte');

const pushRecent = vi.fn(() => Promise.resolve([]));
const watchPath = vi.fn(() => Promise.resolve());
const confirmDiscard = vi.fn(() => Promise.resolve('discard' as const));

beforeEach(async () => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal('requestIdleCallback', undefined);

  document.body.innerHTML = '<div id="mx-preview"></div>';
  shown.session.meta = null;
  noticeStore.current = null;
  statusMessage.clear();
  shown.session.eolOverride = null;
  shown.session.textDirty = false;
  recentStore.entries = [];

  pushRecent.mockClear();
  watchPath.mockClear();
  confirmDiscard.mockClear();

  stubPlatform({ files: { pushRecent, watchPath }, lifecycle: { confirmDiscard, setDirty: () => Promise.resolve() } });
  await closeAllTabs();
});

describe('新規ファイル', () => {
  it('パスを持たない空の文書が開く', async () => {
    expect(await workspace.openUntitled()).toBe(true);

    expect(shown.session.meta).not.toBeNull();
    expect(shown.session.meta?.path).toBeNull();
    expect(shown.session.meta?.encoding).toBe('utf8');
    expect(shown.session.meta?.eol).toBe('lf');
    expect(shown.session.meta?.bom).toBe(false);
    expect(shown.session.isDirty).toBe(false);
  });

  it('最近開いたファイルにも監視にも載せない', async () => {
    await workspace.openUntitled();

    expect(pushRecent).not.toHaveBeenCalled();
    expect(watchPath).not.toHaveBeenCalled();
  });

  it('新しいタブとして開く。いまの文書は残る', async () => {
    await workspace.openUntitled();
    shown.session.textDirty = true;

    await workspace.openUntitled();

    expect(workspace.tabs).toHaveLength(2);
    expect(confirmDiscard).not.toHaveBeenCalled();
  });
});
