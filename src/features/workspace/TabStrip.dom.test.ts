// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { initWindowRole } from '@/features/view';
import { getPlatform, setPlatform, type Platform } from '@/platform';

import { resetTabs, tabsStore, type Tab } from './tabs.svelte';
import TabStrip from './TabStrip.svelte';

const original = getPlatform();

const STRIP_BOTTOM = 33;
const TAB_WIDTH = 100;

let openSatellite: ReturnType<typeof vi.fn>;
let captured: Element[];
let component: ReturnType<typeof mount>;

function tab(id: number): Tab {
  return {
    id,
    meta: { path: `/${id}.md`, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false },
    text: null,
    scrollTop: 0,
    textDirty: false,
    eolOverride: null,
  };
}

function show(ids: number[]): void {
  tabsStore.tabs = ids.map((id) => tab(id));
  // 移した後に隣のタブを読み込ませないよう、表示中のタブは無しにする。
  tabsStore.activeId = null;
  component = mount(TabStrip, { target: document.body });
  flushSync();
}

function pointer(type: string, x: number, y: number, buttons = 1): void {
  const target = type === 'pointerdown' ? document.querySelector('.mx-tab__label') : document.body;
  target?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: y, buttons }));
}

function order(): number[] {
  return tabsStore.tabs.map((t) => t.id);
}

beforeEach(() => {
  resetTabs();
  initWindowRole(null);
  captured = [];
  openSatellite = vi.fn(() => Promise.resolve());
  setPlatform({ ...original, openSatellite } as unknown as Platform);

  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.setPointerCapture = function (this: Element) {
    captured.push(this);
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = [...(this.parentElement?.children ?? [])].indexOf(this);
    return this.classList.contains('mx-tab')
      ? new DOMRect(index * TAB_WIDTH, 0, TAB_WIDTH, STRIP_BOTTOM)
      : new DOMRect(0, 0, 1000, STRIP_BOTTOM);
  });
});

afterEach(async () => {
  await unmount(component);
  setPlatform(original);
  initWindowRole(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('真下に引き出し、本文の上で離すと切り離す', async () => {
  show([1, 2]);

  pointer('pointerdown', 10, 10);
  pointer('pointermove', 10, 300);
  pointer('pointerup', 10, 300, 0);

  await vi.waitFor(() => expect(order()).toEqual([2]));
  expect(openSatellite).toHaveBeenCalledOnce();
});

it('タブ列のすぐ下で離しても切り離さない', async () => {
  show([1, 2]);

  pointer('pointerdown', 10, 10);
  pointer('pointermove', 10, STRIP_BOTTOM + 10);
  pointer('pointerup', 10, STRIP_BOTTOM + 10, 0);

  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(openSatellite).not.toHaveBeenCalled();
  expect(order()).toEqual([1, 2]);
});

it('並べ替えで動かないタブ列がポインタを捕捉する', () => {
  show([1, 2, 3]);

  pointer('pointerdown', 10, 10);
  expect(captured).toEqual([]);
  pointer('pointermove', 140, 10);

  expect(order()).toEqual([2, 1, 3]);
  expect(captured).toEqual([document.querySelector('.mx-tabs')]);
});

it('ボタンを離したことが届かなくても、戻ってきたポインタで並べ替えない', () => {
  show([1, 2, 3]);

  pointer('pointerdown', 10, 10);
  pointer('pointermove', 240, 10);
  const dropped = order();
  pointer('pointermove', 10, 10, 0);

  expect(order()).toEqual(dropped);
});

it('タブが 1 枚のサテライトの中で離しても、窓を作り直さない', async () => {
  initWindowRole({ role: 'satellite' });
  show([1]);

  pointer('pointerdown', 10, 10);
  pointer('pointermove', 10, 300);
  pointer('pointerup', 10, 300, 0);

  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(openSatellite).not.toHaveBeenCalled();
  expect(order()).toEqual([1]);
});
