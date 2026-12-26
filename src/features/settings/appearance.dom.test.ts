// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { clampSetting, DEFAULT_SETTINGS, type Settings } from '@/platform';

import { applyAppearance } from './appearance';

function root(): HTMLElement {
  return document.documentElement;
}

function written(): string[] {
  const style = root().style;
  return Array.from({ length: style.length }, (_, i) => style.item(i)).filter((name) => name.startsWith('--mx-'));
}

function withSettings(patch: Partial<Settings>): Settings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

function surface(id: string): HTMLElement {
  return document.querySelector<HTMLElement>(`#${id}`) as HTMLElement;
}

beforeEach(() => {
  root().removeAttribute('style');
  delete root().dataset['theme'];

  document.body.replaceChildren();
  for (const id of ['mx-preview', 'mx-editor']) {
    const element = document.createElement('div');
    element.id = id;
    document.body.append(element);
  }
});

describe('applyAppearance', () => {
  it('既定値なら、カスタムプロパティを 1 つも書かない', () => {
    applyAppearance(DEFAULT_SETTINGS);

    expect(written()).toEqual([]);
    expect(root().dataset['theme']).toBeUndefined();
  });

  it('既定値に戻すと、書いたものを消す（既定値で上書きしない）', () => {
    applyAppearance(withSettings({ 'preview.maxWidth': 80, theme: 'dark' }));
    expect(written()).toEqual(['--mx-content-width']);

    applyAppearance(DEFAULT_SETTINGS);

    expect(written()).toEqual([]);
    expect(root().dataset['theme']).toBeUndefined();
  });

  it('テーマを data-theme に当てる。system は属性ごと外す', () => {
    applyAppearance(withSettings({ theme: 'dark' }));
    expect(root().dataset['theme']).toBe('dark');

    applyAppearance(withSettings({ theme: 'light' }));
    expect(root().dataset['theme']).toBe('light');

    applyAppearance(withSettings({ theme: 'system' }));
    expect(root().dataset['theme']).toBeUndefined();
  });

  it('本文幅の単位は ch', () => {
    applyAppearance(withSettings({ 'preview.maxWidth': 90 }));

    expect(root().style.getPropertyValue('--mx-content-width')).toBe('90ch');
  });

  it('文字サイズは px、行間は無次元', () => {
    applyAppearance(withSettings({ 'preview.fontSize': 18, 'preview.lineHeight': 2 }));

    expect(root().style.getPropertyValue('--mx-font-size-content')).toBe('18px');
    expect(root().style.getPropertyValue('--mx-line-height')).toBe('2');
  });

  it('フォントは既定スタックの先頭に足す', () => {
    applyAppearance(withSettings({ 'preview.codeFontFamily': 'BIZ UD Gothic', 'preview.fontFamily': 'Noto Sans JP' }));

    expect(root().style.getPropertyValue('--mx-font-code')).toBe('"BIZ UD Gothic", var(--mx-font-code-stack)');
    expect(root().style.getPropertyValue('--mx-font-content')).toBe('"Noto Sans JP", var(--mx-font-content-stack)');
  });

  it('フォントが空文字なら、トークン層のスタックをそのまま使う', () => {
    applyAppearance(withSettings({ 'preview.codeFontFamily': '  ', 'preview.fontFamily': '  ' }));

    expect(written()).toEqual([]);
  });

  it('範囲外の数値は潰してから当てる', () => {
    applyAppearance(withSettings({ 'preview.maxWidth': 100_000 }));

    expect(root().style.getPropertyValue('--mx-content-width')).toBe('200ch');
  });
});

describe('clampSetting (src-tauri/src/settings/schema.rs と揃える)', () => {
  it('上下限で潰す', () => {
    expect(clampSetting('preview.fontSize', 0)).toBe(8);
    expect(clampSetting('preview.fontSize', 999)).toBe(72);
    expect(clampSetting('preview.lineHeight', 0.1)).toBe(1);
    expect(clampSetting('preview.maxWidth', 1)).toBe(20);
  });

  it('数値でない値は既定に落とす', () => {
    expect(clampSetting('preview.fontSize', Number.NaN)).toBe(DEFAULT_SETTINGS['preview.fontSize']);
  });
});

describe('applyPalette (ADR-0013 / ADR-0014)', () => {
  it('既定では属性を付けない', () => {
    applyAppearance(DEFAULT_SETTINGS);

    expect(surface('mx-preview').dataset['mxTheme']).toBeUndefined();
    expect(surface('mx-editor').dataset['mxEditorTheme']).toBeUndefined();
  });

  it('面ごとに独立して当たる', () => {
    applyAppearance(withSettings({ 'preview.theme': 'solarized', 'editor.theme': 'dracula' }));

    expect(surface('mx-preview').dataset['mxTheme']).toBe('solarized');
    expect(surface('mx-editor').dataset['mxEditorTheme']).toBe('dracula');
  });

  it('エディター側は本文と違う属性を使う', () => {
    applyAppearance(withSettings({ 'preview.theme': 'github', 'editor.theme': 'github' }));

    expect(surface('mx-editor').dataset['mxTheme'], '本文用の属性は付けない').toBeUndefined();
    expect(surface('mx-preview').dataset['mxEditorTheme'], 'その逆も').toBeUndefined();
  });

  it('知らない綴りもそのまま属性になる', () => {
    applyAppearance(withSettings({ 'editor.theme': 'my-own-theme' }));

    expect(surface('mx-editor').dataset['mxEditorTheme']).toBe('my-own-theme');
  });

  it('既定に戻すと属性ごと外れる', () => {
    applyAppearance(withSettings({ 'preview.theme': 'gruvbox' }));
    applyAppearance(DEFAULT_SETTINGS);

    expect(surface('mx-preview').dataset['mxTheme']).toBeUndefined();
  });

  it(':root には決して付けない', () => {
    applyAppearance(withSettings({ 'preview.theme': 'github', 'editor.theme': 'github' }));

    expect(root().dataset['mxTheme']).toBeUndefined();
    expect(root().dataset['mxEditorTheme']).toBeUndefined();
  });

  it('面が無ければ何もしない', () => {
    document.body.replaceChildren();

    expect(() => applyAppearance(withSettings({ 'preview.theme': 'nord' }))).not.toThrow();
  });
});

describe('applyTableStyle (preview.tableStyle)', () => {
  it('既定（横罫線のみ）では属性を付けない', () => {
    applyAppearance(DEFAULT_SETTINGS);

    expect(surface('mx-preview').dataset['mxTableStyle']).toBeUndefined();
  });

  it('選んだ引き方が本文の面に付く', () => {
    applyAppearance(withSettings({ 'preview.tableStyle': 'zebra' }));

    expect(surface('mx-preview').dataset['mxTableStyle']).toBe('zebra');
  });

  it('既定に戻すと属性ごと外れる', () => {
    applyAppearance(withSettings({ 'preview.tableStyle': 'grid' }));
    applyAppearance(DEFAULT_SETTINGS);

    expect(surface('mx-preview').dataset['mxTableStyle']).toBeUndefined();
  });

  it(':root には付けない', () => {
    applyAppearance(withSettings({ 'preview.tableStyle': 'grid' }));

    expect(root().dataset['mxTableStyle']).toBeUndefined();
  });
});
