// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import OverlayFixture from '../../tests/OverlayFixture.svelte';
import { Overlay } from './overlay';

const overlay = new Overlay({ focus: 'input' });

beforeEach(() => {
  document.body.innerHTML = '<button id="opener">開く</button>';
  document.querySelector<HTMLElement>('#opener')?.focus();
});

afterEach(() => {
  overlay.close();
});

describe('重ねて表示する画面', () => {
  it('開いている間にもう一度開くと、増やさずに開いている画面へフォーカスを移す', () => {
    overlay.open(OverlayFixture);
    overlay.open(OverlayFixture);

    expect(document.querySelectorAll('input')).toHaveLength(1);
    expect(document.activeElement).toBe(document.querySelector('input'));
  });

  it('閉じると、開く前にフォーカスがあった要素へ戻る', () => {
    overlay.open(OverlayFixture);
    document.querySelector('input')?.focus();

    document.querySelector<HTMLElement>('div button')?.click();

    expect(document.querySelector('input')).toBeNull();
    expect(document.activeElement?.id).toBe('opener');
  });

  it('開く前にフォーカスがあった要素が無くなっていても、閉じられる', () => {
    overlay.open(OverlayFixture);
    document.querySelector('#opener')?.remove();

    overlay.close();

    expect(document.body.childElementCount).toBe(0);
  });

  it('閉じた後に、もう一度開ける', () => {
    overlay.open(OverlayFixture);
    overlay.close();
    overlay.open(OverlayFixture);

    expect(document.querySelectorAll('input')).toHaveLength(1);
  });
});
