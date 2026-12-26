// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeStore } from '@/lib/notices.svelte';
import { DEFAULT_PANES, DEFAULT_SETTINGS, type Bootstrap, type SettingsLoad } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { initSettings, refreshSettings, reportSettingsProblem, settingsStore } from './store.svelte';

function stateKeys(): string[] {
  const proto: object = Object.getPrototypeOf(settingsStore);
  const inherited = Object.entries(Object.getOwnPropertyDescriptors(proto))
    .filter(([k, d]) => k !== 'constructor' && typeof d.get === 'function')
    .map(([k]) => k);
  return [...Object.getOwnPropertyNames(settingsStore), ...inherited];
}

function bootstrapWith(settings: Partial<Bootstrap>): Bootstrap {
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
    ...settings,
  };
}

beforeEach(() => {
  settingsStore.values = DEFAULT_SETTINGS;
  noticeStore.current = null;
});

describe('設定ストア', () => {
  it('設定の値だけを持つ', () => {
    expect(stateKeys()).toEqual(['values', 'saved']);
  });

  it('bootstrap から同期的に初期化する（IPC 往復を作らない）', () => {
    const readSettings = vi.fn();
    stubPlatform({ settings: { readSettings } });

    initSettings(bootstrapWith({ settings: { ...DEFAULT_SETTINGS, theme: 'dark', 'preview.maxWidth': 80 } }));

    expect(settingsStore.values.theme).toBe('dark');
    expect(settingsStore.values['preview.maxWidth']).toBe(80);
    expect(readSettings).not.toHaveBeenCalled();
  });

  it('bootstrap が無くても既定値で動く', () => {
    initSettings(null);
    expect(settingsStore.values).toEqual(DEFAULT_SETTINGS);
  });

  it('読み込んだ時点で見た目に当たっている（後から当てない）', () => {
    initSettings(bootstrapWith({ settings: { ...DEFAULT_SETTINGS, theme: 'dark', 'preview.maxWidth': 80 } }));

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--mx-content-width')).toBe('80ch');

    initSettings(null);
  });

  it('ウィンドウを閉じたときの既定はトレイ常駐', () => {
    expect(DEFAULT_SETTINGS['window.closeToTray']).toBe(true);
  });
});

describe('壊れた settings.json の通知', () => {
  it('消えないエラー通知と「ファイルを開く」を出す', () => {
    reportSettingsProblem({ path: 'C:/conf/settings.json', message: 'expected `,`' });

    const notice = noticeStore.current;
    expect(notice?.level).toBe('error');
    expect(notice?.actions?.map((a) => a.label)).toEqual(['ファイルを開く']);
  });

  it('「ファイルを開く」で設定ファイルを開く', () => {
    const openSettingsFile = vi.fn().mockResolvedValue(undefined);
    stubPlatform({ settings: { openSettingsFile } });

    reportSettingsProblem({ path: 'C:/conf/settings.json', message: 'expected `,`' });
    noticeStore.current?.actions?.[0]?.run();

    expect(openSettingsFile).toHaveBeenCalledOnce();
  });

  it('壊れていなければ何も出さない', () => {
    reportSettingsProblem(null);
    expect(noticeStore.current).toBeNull();
  });
});

describe('settings.json の読み直し', () => {
  function stubRead(load: SettingsLoad): void {
    stubPlatform({ settings: { readSettings: () => Promise.resolve(load) } });
  }

  it('読み直した値を丸ごと当て直す', async () => {
    stubRead({ values: { ...DEFAULT_SETTINGS, theme: 'dark' }, broken: null });

    await refreshSettings();

    expect(settingsStore.values.theme).toBe('dark');
  });

  it('読めない内容に変わっても既定値に戻さない', async () => {
    const kept = { ...DEFAULT_SETTINGS, theme: 'dark' as const };
    stubRead({ values: kept, broken: { path: 'C:/conf/settings.json', message: 'expected `,`' } });

    await refreshSettings();

    expect(settingsStore.values.theme).toBe('dark');
    expect(noticeStore.current?.level).toBe('error');
  });

  it('直ったら壊れている通知を下げる', async () => {
    reportSettingsProblem({ path: 'C:/conf/settings.json', message: 'expected `,`' });
    stubRead({ values: DEFAULT_SETTINGS, broken: null });

    await refreshSettings();

    expect(noticeStore.current).toBeNull();
  });

  it('読み直せなくても直前の値のまま動き続ける', async () => {
    settingsStore.values = { ...DEFAULT_SETTINGS, theme: 'dark' };
    stubPlatform({ settings: { readSettings: () => Promise.reject(new Error('IPC が落ちた')) } });

    await refreshSettings();

    expect(settingsStore.values.theme).toBe('dark');
  });
});
