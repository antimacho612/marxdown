import { t } from '@/i18n';
import { LINE_HEAD } from '@/markdown/protocol';

import type { ChangeMarks } from '../changes';
import { spotsOf } from './change-marks';

export { advanceMarks } from './change-marks';

/** 値は、何か所目の変更かを表す。 */
const CHANGED = 'data-mx-changed';
const REMOVED_CLASS = 'mx-removed';
/** 本文の間に置かれる、文書の内容ではない要素。 */
const NOT_IN_DOCUMENT = `.${REMOVED_CLASS}, .mx-editor`;
const LINE = /\sdata-line="(\d+)"/;

/** 移動した先で、変更の上に残す余白の割合。 */
const LANDING_RATIO = 1 / 5;

export function clearMarks(container: HTMLElement): void {
  for (const element of container.querySelectorAll(`[${CHANGED}]`)) {
    if (element.classList.contains(REMOVED_CLASS)) element.remove();
    else element.removeAttribute(CHANGED);
  }
}

/** `blocks` は、`container` に描画したものを渡す。 */
export function paintMarks(container: HTMLElement, blocks: readonly string[], marks: ChangeMarks): void {
  clearMarks(container);
  const content = container.querySelector('.mx-content') ?? container;
  const elementsOf = blockFinder(content, blocks);

  for (const [index, spot] of spotsOf(marks).entries()) {
    for (const block of spot.blocks) for (const element of elementsOf(block)) element.setAttribute(CHANGED, `${index}`);
    for (const block of spot.removed) {
      const marker = removedMarker(index);
      const next = block < blocks.length ? elementsOf(block)[0] : undefined;
      if (next !== undefined) next.before(marker);
      else if (block > 0)
        elementsOf(block - 1)
          .at(-1)
          ?.after(marker);
      else content.append(marker);
    }
  }
}

function removedMarker(index: number): HTMLElement {
  const marker = document.createElement('div');
  marker.className = REMOVED_CLASS;
  marker.setAttribute(CHANGED, `${index}`);
  marker.setAttribute('role', 'img');
  marker.setAttribute('aria-label', t.changes.removed);
  marker.title = t.changes.removed;
  return marker;
}

/** 生の HTML に包まれたブロックは本文の直下に無いため、行番号で探す。 */
function blockFinder(content: Element, blocks: readonly string[]): (block: number) => Element[] {
  const byLine = new Map<string, Element>();
  for (const element of content.querySelectorAll('[data-line]')) {
    const line = element.getAttribute('data-line') ?? '';
    if (!byLine.has(line)) byLine.set(line, element);
  }
  const headOf = (block: number): Element | undefined => {
    const html = blocks[block] ?? '';
    return LINE_HEAD.test(html) ? byLine.get(LINE.exec(html)?.[1] ?? '') : undefined;
  };

  return (block) => {
    const head = headOf(block) ?? (block === 0 ? content.firstElementChild : null);
    if (head === null) return [];

    const elements = [head];
    const next = headOf(block + 1);
    // 行番号の無い要素は、前のブロックに含まれる。次のブロックを包んでいる要素は、変わっていない部分を含む。
    for (
      let sibling = head.nextElementSibling;
      sibling !== null && !sibling.hasAttribute('data-line') && !(next && sibling.contains(next));
      sibling = sibling.nextElementSibling
    ) {
      if (!sibling.matches(NOT_IN_DOCUMENT)) elements.push(sibling);
    }
    return elements;
  };
}

export interface Visit {
  index: number;
  scrollTop: number;
}

/** 前に移動した位置から動いていなければその隣へ、動いていれば表示中の位置に近い変更へ移動する。 */
export function visitMark(container: HTMLElement, delta: 1 | -1, last: Visit | null): Visit | null {
  const spots = new Map<number, HTMLElement>();
  for (const element of container.querySelectorAll<HTMLElement>(`[${CHANGED}]`)) {
    const index = Number(element.getAttribute(CHANGED));
    if (spots.has(index)) continue;
    // 編集中のブロックは隠れているため、代わりに表示しているエディターへ移動する。
    const editor = element.closest('[data-mx-covered]') && container.querySelector<HTMLElement>('.mx-editor');
    spots.set(index, editor ?? element);
  }
  const elements = [...spots].toSorted(([a], [b]) => a - b);
  if (elements.length === 0) return null;

  const current = container.scrollTop;
  const viewTop = container.getBoundingClientRect().top;
  const limit = container.scrollHeight - container.clientHeight;
  const landingOf = (element: HTMLElement): number => {
    const top = current + element.getBoundingClientRect().top - viewTop - container.clientHeight * LANDING_RATIO;
    return Math.max(0, Math.min(limit, top));
  };

  const from = last !== null && last.scrollTop === current ? elements.findIndex(([index]) => index === last.index) : -1;
  let at: number;
  if (from === -1) {
    const landings = elements.map(([, element]) => landingOf(element));
    at =
      delta === 1
        ? landings.findIndex((landing) => landing >= current - 1)
        : landings.findLastIndex((landing) => landing < current - 1);
    if (at === -1) at = delta === 1 ? 0 : elements.length - 1;
  } else {
    at = (from + delta + elements.length) % elements.length;
  }

  const [index, element] = elements[at]!;
  container.scrollTop = landingOf(element);
  return { index, scrollTop: container.scrollTop };
}
