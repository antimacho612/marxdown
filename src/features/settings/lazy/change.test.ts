// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { documentStore } from '@/features/document';
import { DEFAULT_SETTINGS, getPlatform, setPlatform, type Platform, type Settings } from '@/platform';

import { settingsStore } from '../store.svelte';
import { changeSetting, flushSettingWrites } from './change';

const original = getPlatform();

function stubWrite(impl: (patch: Record<string, unknown>) => Promise<Settings>) {
  const writeSettings = vi.fn(impl);
  setPlatform({ ...original, writeSettings } as Platform);
  return writeSettings;
}

beforeEach(() => {
  settingsStore.values = DEFAULT_SETTINGS;
  documentStore.notice = null;
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset['theme'];
});

afterEach(async () => {
  await flushSettingWrites();
  setPlatform(original);
});

describe('設定の変更 (F-CONF-05)', () => {
  it('見た目は書き戻しを待たずに変わる', () => {
    stubWrite(async () => DEFAULT_SETTINGS);

    changeSetting('preview.maxWidth', 80);

    expect(document.documentElement.style.getPropertyValue('--mx-content-width')).toBe('80ch');
    expect(settingsStore.values['preview.maxWidth']).toBe(80);
  });

  it('連続した変更は 1 回の書き込みにまとまる', async () => {
    const write = stubWrite(async () => ({ ...DEFAULT_SETTINGS, 'preview.fontFamily': 'Meiryo' }));

    changeSetting('preview.fontFamily', 'M');
    changeSetting('preview.fontFamily', 'Me');
    changeSetting('preview.fontFamily', 'Meiryo');
    await flushSettingWrites();

    expect(write).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledWith({ 'preview.fontFamily': 'Meiryo' });
  });

  it('既定に戻すと、キーを消す patch を送る', async () => {
    const write = stubWrite(async () => DEFAULT_SETTINGS);
    settingsStore.values = { ...DEFAULT_SETTINGS, 'preview.fontSize': 22 };

    changeSetting('preview.fontSize', null);
    await flushSettingWrites();

    expect(write).toHaveBeenCalledWith({ 'preview.fontSize': null });
    expect(settingsStore.values['preview.fontSize']).toBe(DEFAULT_SETTINGS['preview.fontSize']);
    expect(document.documentElement.style.getPropertyValue('--mx-font-size-content')).toBe('');
  });

  it('既定値と同じ値を選び直しても、キーを消す', async () => {
    const write = stubWrite(async () => DEFAULT_SETTINGS);
    settingsStore.values = { ...DEFAULT_SETTINGS, theme: 'dark' };

    changeSetting('theme', 'system');
    await flushSettingWrites();

    expect(write).toHaveBeenCalledWith({ theme: null });
  });

  it('範囲外の数値は、当てる前に潰す', () => {
    stubWrite(async () => DEFAULT_SETTINGS);

    changeSetting('preview.lineHeight', 99);

    expect(settingsStore.values['preview.lineHeight']).toBe(3);
  });

  it('書き込みに失敗したら通知バーに出す', async () => {
    stubWrite(() => Promise.reject({ kind: 'settings-broken', message: 'broken' }));

    changeSetting('theme', 'dark');
    await flushSettingWrites();

    expect(documentStore.notice?.level).toBe('error');
    expect(documentStore.notice?.message).toBe('settings.json を読み込めないため、設定を保存できません');
  });
});
