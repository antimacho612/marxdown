// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { measureTables, TableObserver } from './table';

const CONTENT_WIDTH = 600;
const PANE_WIDTH = 900;

/** NOTE: jsdom はレイアウトを持たないため、`clientWidth` と `scrollWidth` を返す値で差し替える。 */
function addTable(container: HTMLElement, natural: number): HTMLElement {
  const table = document.createElement('div');
  table.className = 'mx-table';

  Object.defineProperties(table, {
    clientWidth: { get: () => ('mxWide' in table.dataset ? PANE_WIDTH : CONTENT_WIDTH) },
    scrollWidth: { configurable: true, get: () => Math.max(natural, table.clientWidth) },
  });

  container.append(table);
  return table;
}

const tables = new TableObserver();
let container: HTMLElement;

beforeEach(() => {
  document.body.replaceChildren();
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  tables.release();
});

describe('表の幅の判定（features/preview/table.ts）', () => {
  it('本文幅に収まる表は、張り出さず、見出しを固定できる', () => {
    const table = addTable(container, 400);

    measureTables(container);

    expect(table.dataset['mxWide']).toBeUndefined();
    expect(table.dataset['mxFits']).toBe('');
    expect(table.dataset['mxScrolls']).toBeUndefined();
  });

  it('本文幅に収まらない表は張り出す。そこで収まれば見出しを固定できる', () => {
    const table = addTable(container, 800);

    measureTables(container);

    expect(table.dataset['mxWide']).toBe('');
    expect(table.dataset['mxFits']).toBe('');
  });

  it('張り出しても収まらない表は、横スクロールになる', () => {
    const table = addTable(container, 2000);

    measureTables(container);

    expect(table.dataset['mxWide']).toBe('');
    expect(table.dataset['mxScrolls']).toBe('');
    expect(table.dataset['mxFits']).toBeUndefined();
  });

  it('収まる判定とスクロール判定が同時に付かない', () => {
    const tables = [addTable(container, 400), addTable(container, 800), addTable(container, 2000)];

    measureTables(container);

    for (const table of tables) {
      expect('mxFits' in table.dataset && 'mxScrolls' in table.dataset).toBe(false);
    }
  });

  it('測り直すと、前回の結果を引きずらない', () => {
    const table = addTable(container, 2000);
    measureTables(container);
    expect(table.dataset['mxScrolls']).toBe('');

    Object.defineProperty(table, 'scrollWidth', { get: () => table.clientWidth });
    measureTables(container);

    expect(table.dataset['mxScrolls']).toBeUndefined();
    expect(table.dataset['mxWide']).toBeUndefined();
    expect(table.dataset['mxFits']).toBe('');
  });

  it('表が無ければ何もしない', () => {
    expect(() => {
      measureTables(container);
    }).not.toThrow();
  });
});

describe('幅の監視（N-PERF-05 / N-PERF-06）', () => {
  it('文書を閉じると監視をやめる', () => {
    const disconnect = vi.fn();
    const observe = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe;
        unobserve = vi.fn();
        disconnect = disconnect;
      },
    );

    addTable(container, 400);
    tables.observe(container);
    expect(observe).toHaveBeenCalledTimes(1);

    tables.release();

    expect(disconnect).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
