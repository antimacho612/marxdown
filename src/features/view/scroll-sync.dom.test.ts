// @vitest-environment jsdom
/** NOTE: jsdom の `getBoundingClientRect()` は全部 0 を返すため、`data-line` の位置を差し替える。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  attachEditorScrollPort,
  isScrollSyncActive,
  jumpToEditorLine,
  jumpToPreviewLine,
  startScrollSync,
  stopScrollSync,
  takeEditorLead,
  type EditorScrollPort,
} from './scroll-sync';
import { viewStore } from './store.svelte';

const scrollToLine = vi.fn();
const revealLine = vi.fn();
let topLine = 1;
let notifyEditorScroll: (() => void) | null = null;
const offScroll = vi.fn();

const port: EditorScrollPort = {
  topLine: () => topLine,
  scrollToLine: (line) => scrollToLine(line),
  revealLine: (line, options) => revealLine(line, options),
  onScroll: (listener) => {
    notifyEditorScroll = listener;
    return offScroll;
  },
};

function stubRects(): HTMLElement {
  const preview = document.querySelector<HTMLElement>('#mx-preview');
  if (!preview) throw new Error('プレビューが無い');

  preview.innerHTML = ['0', '9', '19'].map((line) => `<p data-line="${line}">段落 ${line}</p>`).join('');

  preview.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 }) as DOMRect;
  for (const [index, element] of [...preview.children].entries()) {
    element.getBoundingClientRect = () => {
      const top = index * 200 - preview.scrollTop;
      return { top, bottom: top, height: 0 } as DOMRect;
    };
  }

  return preview;
}

beforeEach(() => {
  scrollToLine.mockClear();
  revealLine.mockClear();
  offScroll.mockClear();
  notifyEditorScroll = null;
  topLine = 1;

  stopScrollSync();
  attachEditorScrollPort(port);
  document.body.innerHTML = '<div id="mx-preview"></div>';
  viewStore.scrollSync = true;
});

describe('開始と終了', () => {
  it('Split に入ると同期が始まり、抜けると外れる', () => {
    startScrollSync();
    expect(isScrollSyncActive()).toBe(true);

    stopScrollSync();
    expect(isScrollSyncActive()).toBe(false);
    expect(offScroll).toHaveBeenCalled();
  });

  it('2 回呼んでも二重に始まらない', () => {
    startScrollSync();
    const first = notifyEditorScroll;
    startScrollSync();
    expect(notifyEditorScroll).toBe(first);
  });

  it('抜けたあとはダブルクリックが効かない', () => {
    const preview = stubRects();
    startScrollSync();
    stopScrollSync();

    preview.querySelector('[data-line="9"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(revealLine).not.toHaveBeenCalled();
  });
});

describe('主導権', () => {
  it('エディターが動くとプレビューが追随する', () => {
    const preview = stubRects();
    startScrollSync();

    topLine = 10;
    notifyEditorScroll?.();
    expect(preview.scrollTop).toBe(200);
  });

  it('プレビューが動くとエディターが追随する', () => {
    const preview = stubRects();
    startScrollSync();

    preview.scrollTop = 400;
    preview.dispatchEvent(new Event('scroll'));
    expect(scrollToLine).toHaveBeenCalledWith(20);
  });

  it('動かされた側からは戻さない（循環的な同期を止める）', () => {
    const preview = stubRects();
    startScrollSync();

    topLine = 10;
    notifyEditorScroll?.();
    preview.dispatchEvent(new Event('scroll'));

    expect(scrollToLine).not.toHaveBeenCalled();
  });

  it('主導権をエディターへ移すと、その直後のプレビューの scroll では追随しない', () => {
    const preview = stubRects();
    startScrollSync();

    takeEditorLead();
    preview.scrollTop = 400;
    preview.dispatchEvent(new Event('scroll'));

    expect(scrollToLine).not.toHaveBeenCalled();
  });

  it('同期が OFF なら、どちらも追随しない', () => {
    const preview = stubRects();
    startScrollSync();
    viewStore.scrollSync = false;

    topLine = 10;
    notifyEditorScroll?.();
    preview.dispatchEvent(new Event('scroll'));

    expect(preview.scrollTop).toBe(0);
    expect(scrollToLine).not.toHaveBeenCalled();
  });
});

describe('双方向ジャンプ', () => {
  it('プレビューのダブルクリックで、その行へ飛ぶ', () => {
    const preview = stubRects();
    startScrollSync();

    // `data-line` は 0 始まり、エディターは 1 始まりである。
    preview.querySelector('[data-line="9"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(revealLine).toHaveBeenCalledWith(10, { focus: true });
  });

  it('インライン要素を叩いても、囲んでいるブロックの行になる', () => {
    const preview = stubRects();
    const paragraph = preview.querySelector('[data-line="19"]');
    paragraph?.append(Object.assign(document.createElement('code'), { textContent: 'x' }));
    startScrollSync();

    paragraph?.querySelector('code')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(revealLine).toHaveBeenCalledWith(20, { focus: true });
  });

  it('`data-line` を持たない場所では何も起きない', () => {
    const preview = stubRects();
    startScrollSync();

    preview.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(revealLine).not.toHaveBeenCalled();
  });

  it('同期が OFF でもジャンプは効く', () => {
    const preview = stubRects();
    startScrollSync();
    viewStore.scrollSync = false;

    preview.querySelector('[data-line="9"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(revealLine).toHaveBeenCalledWith(10, { focus: true });
  });

  it('アウトラインからはフォーカスを移さない', () => {
    stubRects();
    startScrollSync();

    jumpToEditorLine(10, { focus: false });
    expect(revealLine).toHaveBeenCalledWith(10, { focus: false });
  });

  it('エディター側からプレビューへも飛べる', () => {
    const preview = stubRects();
    startScrollSync();

    jumpToPreviewLine(20);
    expect(preview.scrollTop).toBe(400);
  });

  it('Split でなくてもエディターへは飛べる（Edit のアウトライン）', () => {
    stubRects();

    jumpToEditorLine(10, { focus: false });
    expect(revealLine).toHaveBeenCalledWith(10, { focus: false });
  });

  it('エディターが載っていなければ、どちらのジャンプも何もしない', () => {
    const preview = stubRects();
    attachEditorScrollPort(null);

    jumpToEditorLine(10);
    jumpToPreviewLine(20);

    expect(revealLine).not.toHaveBeenCalled();
    expect(preview.scrollTop).toBe(0);
  });

  it('プレビューへのジャンプは Split のあいだだけ効く', () => {
    const preview = stubRects();

    jumpToPreviewLine(20);
    expect(preview.scrollTop).toBe(0);
  });
});
