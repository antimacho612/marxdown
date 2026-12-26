// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openJumpPalette } from '@/features/outline/lazy/jump-palette';

import { palette } from './host';
import { openQuickOpen } from './quick-open';

const pressEscape = (): boolean =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  document.body.innerHTML = '<button id="opener">開く</button>';
  document.querySelector<HTMLElement>('#opener')?.focus();
});

afterEach(() => {
  palette.close();
});

describe('パレット', () => {
  it('開いている間に別のパレットを開くと、置き換わる', () => {
    openQuickOpen();
    const first = document.querySelector('input');
    openJumpPalette();

    expect(document.querySelectorAll('input')).toHaveLength(1);
    expect(document.querySelector('input')).not.toBe(first);
  });

  it('置き換えた後に閉じると、最初のパレットを開く前の要素へフォーカスが戻る', () => {
    openQuickOpen();
    document.querySelector('input')?.focus();
    openJumpPalette();
    document.querySelector('input')?.focus();

    palette.close();

    expect(document.activeElement?.id).toBe('opener');
  });

  it('Esc で閉じる', () => {
    openQuickOpen();

    expect(pressEscape()).toBe(false);

    expect(document.querySelector('input')).toBeNull();
    expect(pressEscape()).toBe(true);
  });
});
