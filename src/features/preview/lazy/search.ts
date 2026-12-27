/** NOTE: `<mark>` で包むと段階的描画や行の対応を壊すため、CSS Custom Highlight API を使う。 */
import { t } from '@/i18n';
import { bindKeys } from '@/lib/shortcuts';

import { previewSurface } from '../surface';

/** Range を大量に生成すると応答が停止するため、上限で打ち切る。 */
const MAX_MATCHES = 2000;

const HIGHLIGHT_ALL = 'mx-search';
const HIGHLIGHT_CURRENT = 'mx-search-current';

interface SearchState {
  container: HTMLElement;
  panel: HTMLElement;
  input: HTMLInputElement;
  counter: HTMLElement;
  ranges: Range[];
  index: number;
  truncated: boolean;
  unbind: () => void;
}

let state: SearchState | null = null;

function supported(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';
}

export function openSearch(container: HTMLElement): void {
  if (state) {
    state.input.select();
    state.input.focus();
    return;
  }
  state = mount(container);
  state.input.focus();
}

export function closeSearch(): void {
  if (!state) return;
  state.unbind();
  clearHighlights();
  state.panel.remove();
  state = null;
}

export function isOpen(): boolean {
  return state !== null;
}

export function refresh(): void {
  if (state) run(state, 0);
}

previewSurface.onRendered(refresh);

function mount(container: HTMLElement): SearchState {
  const panel = document.createElement('div');
  panel.className = 'mx-search';
  panel.setAttribute('role', 'search');

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'mx-search__input';
  input.setAttribute('aria-label', t.search.label);
  input.placeholder = t.search.placeholder;

  const counter = document.createElement('span');
  counter.className = 'mx-search__counter';
  counter.setAttribute('aria-live', 'polite');

  const prev = button('mx-search__nav', '‹', t.search.previous, () => step(-1));
  const next = button('mx-search__nav', '›', t.search.next, () => step(1));
  const close = button('mx-search__close', '✕', t.search.close, closeSearch);

  panel.append(input, counter, prev, next, close);
  document.body.append(panel);

  const unbind = bindKeys([
    { key: 'F3', run: () => step(1) },
    { key: 'Shift+F3', run: () => step(-1) },
    { key: 'Escape', run: () => closeSearch() },
  ]);

  const created: SearchState = {
    container,
    panel,
    input,
    counter,
    ranges: [],
    index: 0,
    truncated: false,
    unbind,
  };

  input.addEventListener('input', () => run(created, 0));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    step(event.shiftKey ? -1 : 1);
  });

  return created;
}

function button(className: string, label: string, aria: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = label;
  el.setAttribute('aria-label', aria);
  el.addEventListener('click', onClick);
  return el;
}

function run(current: SearchState, index: number): void {
  const query = current.input.value;

  clearHighlights();
  current.ranges = [];
  current.truncated = false;
  current.index = 0;

  if (query === '') {
    render(current);
    return;
  }

  const { ranges, truncated } = findRanges(current.container, query);
  current.ranges = ranges;
  current.truncated = truncated;
  current.index = ranges.length === 0 ? 0 : Math.min(index, ranges.length - 1);

  paintHighlights(current);
  render(current);
  reveal(current);
}

function step(delta: number): void {
  if (!state || state.ranges.length === 0) return;
  const count = state.ranges.length;
  state.index = (state.index + delta + count) % count;
  paintHighlights(state);
  render(state);
  reveal(state);
}

/** 要素をまたぐ語も検出できるよう、連結した文字列で検索する。 */
function findRanges(container: HTMLElement, query: string): { ranges: Range[]; truncated: boolean } {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if ((node.textContent ?? '') === '') return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('.mx-search, .mx-editor, [data-mx-covered]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
    starts.push(text.length);
    text += node.textContent ?? '';
  }

  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const ranges: Range[] = [];

  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    if (ranges.length >= MAX_MATCHES) return { ranges, truncated: true };

    const range = toRange(nodes, starts, at, at + needle.length);
    if (range) ranges.push(range);
    from = at + Math.max(1, needle.length);
  }

  return { ranges, truncated: false };
}

function toRange(nodes: Text[], starts: number[], start: number, end: number): Range | null {
  const startAt = locate(nodes, starts, start);
  const endAt = locate(nodes, starts, end);
  if (!startAt || !endAt) return null;

  const range = document.createRange();
  range.setStart(startAt.node, startAt.offset);
  range.setEnd(endAt.node, endAt.offset);
  return range;
}

function locate(nodes: Text[], starts: number[], position: number): { node: Text; offset: number } | null {
  let lo = 0;
  let hi = nodes.length - 1;
  let found = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const at = starts[mid];
    if (at === undefined) break;
    if (at <= position) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const node = nodes[found];
  const base = starts[found];
  if (!node || base === undefined) return null;

  const length = node.textContent?.length ?? 0;
  return { node, offset: Math.min(position - base, length) };
}

function paintHighlights(current: SearchState): void {
  if (!supported()) return;

  const currentRange = current.ranges[current.index];
  const others = current.ranges.filter((r) => r !== currentRange);

  CSS.highlights.set(HIGHLIGHT_ALL, new Highlight(...others));
  CSS.highlights.set(HIGHLIGHT_CURRENT, currentRange ? new Highlight(currentRange) : new Highlight());
}

function clearHighlights(): void {
  if (!supported()) return;
  CSS.highlights.delete(HIGHLIGHT_ALL);
  CSS.highlights.delete(HIGHLIGHT_CURRENT);
}

function render(current: SearchState): void {
  const count = current.ranges.length;
  current.counter.textContent =
    current.input.value === ''
      ? ''
      : count === 0
        ? t.search.noMatch
        : t.search.position(current.index + 1, count, current.truncated);

  current.panel.dataset['mxEmpty'] = current.input.value !== '' && count === 0 ? 'true' : 'false';
}

function reveal(current: SearchState): void {
  const range = current.ranges[current.index];
  if (!range) return;

  const rect = range.getBoundingClientRect();
  const view = current.container.getBoundingClientRect();
  if (rect.top >= view.top && rect.bottom <= view.bottom) return;

  current.container.scrollTop += rect.top - view.top - view.height / 3;
}
