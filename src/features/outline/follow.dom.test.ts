// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { followHeadings, headingAtLine } from './follow';

/** NOTE: jsdom に `IntersectionObserver` は無い。 */
interface FakeEntry {
  target: Element;
  top: number;
}

const LINE = 60;

class FakeObserver {
  static latest: FakeObserver | null = null;

  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  observed: Element[] = [];
  disconnectCount = 0;

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.options = options;
    FakeObserver.latest = this;
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  disconnect(): void {
    this.observed = [];
    this.disconnectCount++;
  }

  unobserve(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  emit(entries: FakeEntry[]): void {
    const payload = entries.map((entry) => ({
      target: entry.target,
      boundingClientRect: { top: entry.top } as DOMRectReadOnly,
      rootBounds: { top: 0, bottom: LINE } as DOMRectReadOnly,
      isIntersecting: entry.top >= 0 && entry.top <= LINE,
      intersectionRatio: 0,
      intersectionRect: {} as DOMRectReadOnly,
      time: 0,
    })) as unknown as IntersectionObserverEntry[];
    this.callback(payload, this as unknown as IntersectionObserver);
  }
}

let container: HTMLElement;
let active: number[];

function seed(count: number): HTMLElement[] {
  container.innerHTML = `<div class="mx-content">${Array.from(
    { length: count },
    (_, i) => `<h2 data-line="${i}">見出し ${i}</h2><p>本文</p>`,
  ).join('')}</div>`;
  return [...container.querySelectorAll('h2')];
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  document.body.innerHTML = '<div id="mx-preview"></div>';
  container = document.querySelector('#mx-preview') as HTMLElement;
  active = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('アウトラインのスクロール追従 (N-PERF-05)', () => {
  it('ポーリングではなく IntersectionObserver で見る', () => {
    seed(3);
    vi.useFakeTimers();

    const follower = followHeadings(container, (i) => active.push(i));

    expect(vi.getTimerCount()).toBe(0);
    expect(FakeObserver.latest?.observed).toHaveLength(3);
    expect(FakeObserver.latest?.options?.root).toBe(container);

    follower.stop();
    vi.useRealTimers();
  });

  it('検出線を越えた最後の見出しが現在位置になる', () => {
    const headings = seed(3);
    followHeadings(container, (i) => active.push(i));
    const observer = FakeObserver.latest;

    observer?.emit([
      { target: headings[0] as Element, top: 10 },
      { target: headings[1] as Element, top: 300 },
      { target: headings[2] as Element, top: 700 },
    ]);
    expect(active.at(-1)).toBe(0);

    observer?.emit([{ target: headings[1] as Element, top: 40 }]);
    expect(active.at(-1)).toBe(1);

    observer?.emit([{ target: headings[2] as Element, top: -20 }]);
    expect(active.at(-1)).toBe(2);
  });

  it('上へ戻ると現在位置も戻る', () => {
    const headings = seed(2);
    followHeadings(container, (i) => active.push(i));
    const observer = FakeObserver.latest;

    observer?.emit([
      { target: headings[0] as Element, top: -100 },
      { target: headings[1] as Element, top: 20 },
    ]);
    expect(active.at(-1)).toBe(1);

    observer?.emit([{ target: headings[1] as Element, top: 200 }]);
    expect(active.at(-1)).toBe(0);
  });

  it('同じ位置のままなら通知しない（無駄な再描画を起こさない）', () => {
    const headings = seed(2);
    followHeadings(container, (i) => active.push(i));
    const observer = FakeObserver.latest;

    observer?.emit([{ target: headings[0] as Element, top: 10 }]);
    observer?.emit([{ target: headings[0] as Element, top: 5 }]);
    observer?.emit([{ target: headings[0] as Element, top: 0 }]);

    expect(active).toEqual([0]);
  });

  it('後から増えた見出しを refresh で拾い、現在位置を先頭へ跳ね返さない', () => {
    const headings = seed(2);
    const follower = followHeadings(container, (i) => active.push(i));

    FakeObserver.latest?.emit([
      { target: headings[0] as Element, top: -100 },
      { target: headings[1] as Element, top: 10 },
    ]);
    expect(active.at(-1)).toBe(1);

    const content = container.querySelector('.mx-content') as HTMLElement;
    content.insertAdjacentHTML('beforeend', '<h2 data-line="9">後から来た見出し</h2>');
    follower.refresh();

    expect(FakeObserver.latest?.observed).toHaveLength(3);
    expect(active.at(-1)).toBe(1);
  });

  it('stop で観測をやめる（ペインを閉じたらコストがゼロになる）', () => {
    seed(3);
    const follower = followHeadings(container, (i) => active.push(i));

    follower.stop();

    expect(FakeObserver.latest?.observed).toHaveLength(0);
  });

  it('見出しが数百個でも観測は 1 つだけ', () => {
    seed(400);
    followHeadings(container, (i) => active.push(i));

    expect(FakeObserver.latest?.observed).toHaveLength(400);
    expect(FakeObserver.latest?.disconnectCount).toBe(1);
  });
});

describe('Edit の現在位置（カーソル行）', () => {
  const items = [
    { line: 2, level: 2, text: 'a', slug: 'a' },
    { line: 9, level: 2, text: 'b', slug: 'b' },
    { line: 19, level: 2, text: 'c', slug: 'c' },
  ];

  it('見出しより前は、どの見出しの中でもない', () => {
    expect(headingAtLine(items, 1)).toBe(-1);
  });

  it('見出しの行そのものは、その見出し', () => {
    expect(headingAtLine(items, 3)).toBe(0);
    expect(headingAtLine(items, 10)).toBe(1);
  });

  it('見出しと見出しのあいだは、手前の見出し', () => {
    expect(headingAtLine(items, 9)).toBe(0);
    expect(headingAtLine(items, 19)).toBe(1);
  });

  it('最後の見出しより後ろは、最後の見出し', () => {
    expect(headingAtLine(items, 9999)).toBe(2);
  });

  it('見出しが 1 つも無ければ -1', () => {
    expect(headingAtLine([], 1)).toBe(-1);
  });
});
