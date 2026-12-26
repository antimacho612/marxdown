// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';

import { previewTheme } from './preview-theme';

function style(): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>('style#mx-preview-theme');
}

beforeEach(() => {
  noticeStore.current = null;
});

describe('bootstrap 由来の配色 (ADR-0014)', () => {
  it('同期的に当たり、カタログを待たない', async () => {
    previewTheme.prime({ id: 'mine', declarations: '--mx-color-bg: #010203;' });
    previewTheme.apply('mine');

    expect(style()?.textContent).toContain("[data-mx-theme='mine']");
    expect(style()?.textContent).toContain('--mx-color-bg: #010203;');

    await expect(previewTheme.whenApplied()).resolves.toBeUndefined();
  });

  it('セレクタを含む規則も面の中に収まる', () => {
    previewTheme.prime({ id: 'mine', declarations: '--mx-color-bg: #010203;\nh1 { color: red }' });
    previewTheme.apply('mine');

    const rules = [...(style()?.sheet?.cssRules ?? [])];
    expect(rules, '外へ出た規則が無い').toHaveLength(1);
    expect((rules[0] as CSSStyleRule).cssText).toContain('h1');
  });

  it('既定に戻すと注入したものが残らない', () => {
    previewTheme.prime({ id: 'mine', declarations: '--mx-color-bg: #010203;' });
    previewTheme.apply('mine');
    previewTheme.apply('default');

    expect(style()?.textContent).toBe('');
  });

  it('面の外へ出る宣言は丸ごと拒否し、本文を描いた後に通知する', () => {
    previewTheme.prime({ id: 'escaping', declarations: '--mx-color-bg: #000000; } .mx-titlebar { display: none; ' });
    previewTheme.apply('escaping');

    expect(style()?.textContent).toBe('');
    expect(noticeStore.current, '起動中は出さない').toBeNull();

    previewTheme.enableNotices();

    expect(noticeStore.current?.message).toBe(t.themes.rejected);
    expect(noticeStore.current?.level).toBe('warning');
  });
});
