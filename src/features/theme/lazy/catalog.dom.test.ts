// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getPlatform, setPlatform, type Platform, type UserTheme } from '@/platform';

import type { Surface } from '../inject';
import { applyTheme, listThemes, refreshUserThemes } from './catalog';
import { PRESETS } from './presets';

const original = getPlatform();

function stub(themes: UserTheme[]): void {
  setPlatform({ ...original, listUserThemes: () => Promise.resolve(themes) } as Platform);
}

function injected(surface: Surface = 'editor'): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>(`style#mx-${surface}-theme`);
}

function rules(surface: Surface = 'editor'): CSSRule[] {
  return [...(injected(surface)?.sheet?.cssRules ?? [])];
}

beforeEach(async () => {
  document.head.replaceChildren();
  stub([]);
  await refreshUserThemes();
});

afterEach(() => {
  setPlatform(original);
});

describe('組み込みの配色 (ADR-0014)', () => {
  /** 枚数は ADR-0014 で決めた値である。 */
  it('50 枚ある', () => {
    expect(Object.keys(PRESETS)).toHaveLength(50);
  });

  it('id は themes.rs の valid_id が通す綴りに収まっている', () => {
    for (const id of Object.keys(PRESETS)) {
      expect(id, id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/u);
    }
  });

  it('表示名が重複していない', () => {
    const labels = Object.values(PRESETS).map((preset) => preset.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('配色の適用 (ADR-0014)', () => {
  it('default は何も注入しない', () => {
    expect(applyTheme('editor', 'default')).toBe('default');
    expect(injected()?.textContent).toBe('');
  });

  it('組み込みの配色は、その id の属性セレクタ 1 つに収まる', () => {
    expect(applyTheme('editor', 'dracula')).toBe('applied');

    expect(rules()).toHaveLength(1);
    const rule = rules()[0] as CSSStyleRule;
    expect(rule.selectorText.replaceAll('"', "'")).toBe("[data-mx-editor-theme='dracula']");
    expect(rule.style.getPropertyValue('--mx-color-bg')).toBe('#282a36');
  });

  it('ダーク専用の配色は color-scheme を固定する', () => {
    applyTheme('editor', 'dracula');
    expect((rules()[0] as CSSStyleRule).style.getPropertyValue('color-scheme')).toBe('dark');

    applyTheme('editor', 'github');
    expect((rules()[0] as CSSStyleRule).style.getPropertyValue('color-scheme'), 'ペアは固定しない').toBe('');
  });

  it('カタログに無い id は何も注入せず unknown を返す', () => {
    expect(applyTheme('editor', 'no-such-theme')).toBe('unknown');
    expect(injected()?.textContent).toBe('');
  });

  it('切り替えると前の配色は残らない', () => {
    applyTheme('editor', 'dracula');
    applyTheme('editor', 'monokai');

    expect(rules()).toHaveLength(1);
    expect((rules()[0] as CSSStyleRule).selectorText.replaceAll('"', "'")).toBe("[data-mx-editor-theme='monokai']");
  });

  it('プレビューとエディターは互いの配色を上書きしない', () => {
    applyTheme('preview', 'github');
    applyTheme('editor', 'dracula');

    expect((rules('preview')[0] as CSSStyleRule).selectorText.replaceAll('"', "'")).toBe("[data-mx-theme='github']");
    expect((rules('editor')[0] as CSSStyleRule).selectorText.replaceAll('"', "'")).toBe(
      "[data-mx-editor-theme='dracula']",
    );

    applyTheme('preview', 'default');
    expect(injected('preview')?.textContent).toBe('');
    expect(rules('editor')).toHaveLength(1);
  });
});

describe('ユーザーが追加した配色 (ADR-0014)', () => {
  it('themes/ のファイルは組み込みと同じカタログに載る', async () => {
    stub([{ id: 'mine', declarations: '--mx-color-bg: #010203;' }]);
    await refreshUserThemes();

    expect(listThemes().some((theme) => theme.id === 'mine' && theme.user)).toBe(true);
    expect(applyTheme('editor', 'mine')).toBe('applied');
    expect((rules()[0] as CSSStyleRule).style.getPropertyValue('--mx-color-bg')).toBe('#010203');
  });

  it('同じ id ならユーザー側が勝つ', async () => {
    stub([{ id: 'dracula', declarations: '--mx-color-bg: #010203;' }]);
    await refreshUserThemes();

    applyTheme('editor', 'dracula');
    expect((rules()[0] as CSSStyleRule).style.getPropertyValue('--mx-color-bg')).toBe('#010203');

    const listed = listThemes().filter((theme) => theme.id === 'dracula');
    expect(listed, '一覧に 2 度出さない').toHaveLength(1);
    expect(listed[0]?.user).toBe(true);
  });

  it('波かっこを閉じて外へ出る宣言は丸ごと拒否する', async () => {
    stub([{ id: 'escaping', declarations: '--mx-color-bg: #000000; } .mx-titlebar { display: none; ' }]);
    await refreshUserThemes();

    expect(applyTheme('editor', 'escaping')).toBe('rejected');
    expect(injected()?.textContent).toBe('');
  });

  it('color-scheme を書いた配色は、その明暗として一覧に出る', async () => {
    stub([{ id: 'mine', declarations: 'color-scheme: dark; --mx-color-bg: #010203;' }]);
    await refreshUserThemes();

    expect(listThemes().find((theme) => theme.id === 'mine')?.scheme).toBe('dark');
  });

  it('1 枚も無くても組み込みは選べる', () => {
    expect(listThemes()).toHaveLength(50);
    expect(applyTheme('editor', 'nord')).toBe('applied');
  });
});
