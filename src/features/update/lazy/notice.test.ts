import { afterEach, describe, expect, it, vi } from 'vitest';

import { documentStore } from '@/features/document';
import { tUpdate } from '@/i18n/update';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform, type InstallRefusal, type UpdateInfo } from '@/platform';

import { stubPlatform } from '../../../../tests/platform';
import { checkForUpdates, notifyAvailable } from './notice';

const INFO: UpdateInfo = { version: '0.2.0', notesUrl: 'https://example.com/v0.2.0' };

afterEach(() => {
  noticeStore.current = null;
  documentStore.statusMessage = null;
});

describe('自動の確認', () => {
  it('見つかった版を通知バーに出す', async () => {
    await notifyAvailable(INFO);

    expect(noticeStore.current?.message).toBe(tUpdate.available('0.2.0'));
    expect(noticeStore.current?.actions?.map((a) => a.label)).toEqual([tUpdate.install, tUpdate.notes]);
  });

  it('既に出ている通知を上書きしない', async () => {
    const existing = { level: 'warning' as const, message: '外部で変更されました' };
    noticeStore.current = existing;

    await notifyAvailable(INFO);

    expect(noticeStore.current).toStrictEqual(existing);
  });
});

describe('手動の確認', () => {
  it('新しい版が無ければステータスバーで伝える', async () => {
    stubPlatform({ shell: { checkUpdate: () => Promise.resolve(null) } });

    await checkForUpdates();

    expect(documentStore.statusMessage).toBe(tUpdate.upToDate);
    expect(noticeStore.current).toBeNull();
  });

  it('失敗は通知バーに出す', async () => {
    stubPlatform({ shell: { checkUpdate: () => Promise.reject(new Error('offline')) } });

    await checkForUpdates();

    expect(noticeStore.current).toMatchObject({ level: 'error', message: tUpdate.checkFailed });
  });
});

describe('プレビューの OS（ADR-0028 §3.8）', () => {
  it('確認せず、Releases の一覧へ誘導する', async () => {
    const bootstrap = getPlatform().lifecycle.getBootstrap();
    const checkUpdate = vi.fn(() => Promise.resolve(INFO));
    const openExternal = vi.fn(() => Promise.resolve());
    stubPlatform({
      lifecycle: { getBootstrap: () => (bootstrap ? { ...bootstrap, platform: 'macos' } : null) },
      shell: { checkUpdate, openExternal },
    });

    await checkForUpdates();

    expect(checkUpdate).not.toHaveBeenCalled();
    expect(noticeStore.current?.message).toBe(tUpdate.manual);
    noticeStore.current?.actions?.[0]?.run();
    expect(openExternal).toHaveBeenCalledWith('https://github.com/antimacho612/marxdown/releases');
  });
});

describe('適用', () => {
  async function pressInstall(refusal: () => Promise<InstallRefusal>): Promise<void> {
    const installUpdate = vi.fn(refusal);
    stubPlatform({ shell: { checkUpdate: () => Promise.resolve(INFO), installUpdate } });
    await checkForUpdates();
    noticeStore.current?.actions?.[0]?.run();
    await vi.waitFor(() => expect(installUpdate).toHaveBeenCalled());
  }

  it('未保存の変更があれば、同じ操作を残して保存を促す', async () => {
    await pressInstall(() => Promise.resolve('dirty'));

    await vi.waitFor(() => expect(noticeStore.current?.level).toBe('warning'));
    expect(noticeStore.current?.message).toBe(tUpdate.dirty);
    expect(noticeStore.current?.actions?.map((a) => a.label)).toEqual([tUpdate.install]);
  });

  it('失敗は通知バーに出す', async () => {
    await pressInstall(() => Promise.reject(new Error('signature')));

    await vi.waitFor(() => expect(noticeStore.current?.level).toBe('error'));
    expect(noticeStore.current?.message).toBe(tUpdate.installFailed);
  });
});
