// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { documentStore } from '@/features/document';
import { t } from '@/i18n';

import { applyPreviewTheme, awaitPreviewTheme, enableThemeNotices, primePreviewTheme } from './index';

function style(): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>('style#mx-preview-theme');
}

beforeEach(() => {
  documentStore.notice = null;
});

describe('bootstrap 由来の配色 (ADR-0014)', () => {
  it('同期的に当たり、カタログを待たない', async () => {
    primePreviewTheme({ id: 'mine', declarations: '--mx-color-bg: #010203;' });
    applyPreviewTheme('mine');

    expect(style()?.textContent).toContain("[data-mx-theme='mine']");
    expect(style()?.textContent).toContain('--mx-color-bg: #010203;');

    await expect(awaitPreviewTheme()).resolves.toBeUndefined();
  });

  it('セレクタを含む規則も面の中に収まる', () => {
    primePreviewTheme({ id: 'mine', declarations: '--mx-color-bg: #010203;\nh1 { color: red }' });
    applyPreviewTheme('mine');

    const rules = [...(style()?.sheet?.cssRules ?? [])];
    expect(rules, '外へ出た規則が無い').toHaveLength(1);
    expect((rules[0] as CSSStyleRule).cssText).toContain('h1');
  });

  it('既定に戻すと注入したものが残らない', () => {
    primePreviewTheme({ id: 'mine', declarations: '--mx-color-bg: #010203;' });
    applyPreviewTheme('mine');
    applyPreviewTheme('default');

    expect(style()?.textContent).toBe('');
  });

  it('面の外へ出る宣言は丸ごと拒否し、本文を描いた後に通知する', () => {
    primePreviewTheme({ id: 'escaping', declarations: '--mx-color-bg: #000000; } .mx-titlebar { display: none; ' });
    applyPreviewTheme('escaping');

    expect(style()?.textContent).toBe('');
    expect(documentStore.notice, '起動中は出さない').toBeNull();

    enableThemeNotices();

    expect(documentStore.notice?.message).toBe(t.themes.rejected);
    expect(documentStore.notice?.level).toBe('warning');
  });
});
