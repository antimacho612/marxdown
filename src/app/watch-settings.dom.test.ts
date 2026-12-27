// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ExplorerFeature from '@/features/explorer';
import { settingsStore } from '@/features/settings';
import type * as WorkspaceFeature from '@/features/workspace';
import { DEFAULT_SETTINGS, type Settings } from '@/platform';

const reloadTree = vi.fn(() => Promise.resolve());
const renderNow = vi.fn(() => Promise.resolve());
const clearMarks = vi.fn();

vi.mock('@/features/workspace', async (importOriginal) => ({
  ...((await importOriginal()) as typeof WorkspaceFeature),
  liveRender: { renderNow: () => renderNow() },
  changeTracker: { clear: () => clearMarks() },
}));

vi.mock('@/features/explorer', async (importOriginal) => ({
  ...((await importOriginal()) as typeof ExplorerFeature),
  reloadTree: () => reloadTree(),
}));

const { watchExcluded, watchHighlightChanges, watchRenderSettings } = await import('./watch-settings.svelte');

function change(patch: Partial<Settings>): void {
  settingsStore.values = { ...settingsStore.values, ...patch };
  flushSync();
}

beforeAll(() => {
  settingsStore.values = DEFAULT_SETTINGS;
  watchRenderSettings();
  flushSync();
});

beforeEach(() => {
  renderNow.mockClear();
});

describe('watchRenderSettings', () => {
  it('購読を始めた時点では描き直さない', () => {
    expect(renderNow).not.toHaveBeenCalled();
  });

  it('CSS だけで反映できる設定では描き直さない', () => {
    change({ 'preview.fontSize': 20 });
    expect(renderNow).not.toHaveBeenCalled();
  });

  it('同じ値での差し替え（保存の完了・設定ファイルの読み直し）では描き直さない', () => {
    change({});
    change({});
    expect(renderNow).not.toHaveBeenCalled();
  });

  it('改行の扱いが変わったら 1 回だけ描き直す', () => {
    change({ 'preview.softBreak': true });
    expect(renderNow).toHaveBeenCalledTimes(1);

    change({ 'preview.fontFamily': 'Meiryo' });
    expect(renderNow).toHaveBeenCalledTimes(1);
  });

  it('追加記法が変わったら 1 回だけ描き直す', () => {
    change({ 'markdown.subscript': true });
    expect(renderNow).toHaveBeenCalledTimes(1);
  });

  it('Marp のテーマは入力が止まってから 1 回だけ描き直す', () => {
    vi.useFakeTimers();
    try {
      change({ 'marp.themes': ['C:/t'] });
      change({ 'marp.themes': ['C:/th'] });
      change({ 'marp.themes': ['C:/themes'] });
      expect(renderNow).not.toHaveBeenCalled();

      vi.advanceTimersByTime(500);
      expect(renderNow).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Marp のテーマを待っている間に他の設定が変わったら、待たずに 1 回だけ描き直す', () => {
    vi.useFakeTimers();
    try {
      change({ 'marp.themes': ['C:/other'] });
      change({ 'preview.softBreak': false });
      expect(renderNow).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(500);
      expect(renderNow).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('watchExcluded', () => {
  it('除外の設定が保存されたら、木を 1 回だけ読み直す', () => {
    settingsStore.sync(DEFAULT_SETTINGS);
    const stop = watchExcluded();
    flushSync();
    const next: Settings = { ...DEFAULT_SETTINGS, 'explorer.exclude': ['node_modules'] };

    change(next);
    expect(reloadTree).not.toHaveBeenCalled();

    settingsStore.sync(next);
    flushSync();
    settingsStore.sync({ ...next, theme: 'dark' });
    flushSync();
    stop();

    expect(reloadTree).toHaveBeenCalledTimes(1);
  });
});

describe('watchHighlightChanges', () => {
  it('OFF にしたときだけ、付いている印を消す', () => {
    const stop = watchHighlightChanges();
    flushSync();
    change({ 'preview.fontSize': 21 });
    expect(clearMarks).not.toHaveBeenCalled();

    change({ 'preview.highlightChanges': false });
    expect(clearMarks).toHaveBeenCalledTimes(1);
    stop();
  });
});
