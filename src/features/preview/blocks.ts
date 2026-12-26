/** NOTE: 本文内の検索やアンカーが壊れるため、仮想スクロールは使わない（ADR-0010）。 */
import { requestIdle, type IdleDeadline } from '@/lib/idle';
import { LINE_HEAD } from '@/markdown/protocol';
import { sanitize } from '@/markdown/sanitize';

export const FIRST_CHUNK_BLOCKS = 40;
export const CHUNK_BLOCKS = 200;

/** 生の HTML が複数のブロックを包む場合は、包まれたブロックをまとめて 1 つとして持つ。 */
interface Placed {
  blocks: readonly string[];
  /** 次の `Placed` の `head` の手前までが、この要素に属するノードである。 */
  head: ChildNode;
}

/** 描画したブロックの代わりに表示する要素。描画し直しても同じ場所に残す（ADR-0030）。 */
export interface Held {
  element: HTMLElement;
  /** 代わりに表示する行の範囲。0 始まりで、`end` の行を含む。 */
  lines: () => { start: number; end: number };
  /** 置き場所が無くなる直前に呼ぶ。呼ばれた側は `element` を別の場所へ移す。 */
  onEvicted: () => void;
}

/** 描画したブロック 1 つ分。生の HTML が複数のブロックを包む場合は、まとめて 1 つになる。 */
export interface RenderedBlock {
  /** 0 始まりの行番号。先頭のブロックが行番号の無い HTML で始まる場合は `null`。 */
  line: number | null;
  /** 次のブロックの `head` の手前までが、このブロックのノードである。 */
  head: ChildNode;
}

/** 描画したブロックと DOM の対応を持ち、変わったブロックだけを差し替える。 */
export class BlockView {
  readonly container: HTMLElement;
  #content: HTMLElement | null = null;
  #placed: Placed[] = [];
  #frontMatter: { html: string; element: Element | null } | null = null;
  #running: object | null = null;
  #held: Held | null = null;
  #covered: Element[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
  }

  get blocks(): RenderedBlock[] {
    return this.#placed.map(({ blocks, head }) => ({ line: firstLineOf(blocks), head }));
  }

  /** 描画したブロックが無ければ、空の本文の中に置く。 */
  hold(held: Held): void {
    this.release();
    // 残したままにすると、`#settle` が元の場所との間にあるブロックをすべて動かす。
    held.element.remove();
    this.#ensureContent();
    this.#held = held;
    this.#settle();
  }

  /** `element` は移動しない。 */
  release(): void {
    this.#held = null;
    for (const element of this.#covered) element.removeAttribute(COVERED);
    this.#covered = [];
  }

  clear(): void {
    this.#held?.onEvicted();
    this.release();
    this.#running = null;
    this.#content = null;
    this.#placed = [];
    this.#frontMatter = null;
    this.container.replaceChildren();
  }

  /** 先頭のブロックだけを同期で描画する。返す Promise は、残りを追記し終えると `true`、打ち切られると `false` になる。 */
  replace(blocks: readonly string[], frontMatterHtml: string | null): Promise<boolean> {
    this.clear();
    this.#syncFrontMatter(frontMatterHtml);
    this.#append(blocks.slice(0, FIRST_CHUNK_BLOCKS));
    return this.#appendInIdle(blocks, FIRST_CHUNK_BLOCKS);
  }

  /** 描画済みの範囲だけを同期で更新し、残りを追記する。 */
  extend(blocks: readonly string[], frontMatterHtml: string | null): Promise<boolean> {
    const count = this.#placed.reduce((sum, placed) => sum + placed.blocks.length, 0);
    this.patch(blocks.slice(0, count), frontMatterHtml);
    return this.#appendInIdle(blocks, count);
  }

  /** NOTE: 段階的に描画し直すと途中の高さが足りずスクロール位置が切り詰められるため、最後まで同期的に終える。 */
  patch(blocks: readonly string[], frontMatterHtml: string | null): 'patched' | 'repainted' {
    this.#running = null;
    const patched = this.#tryPatch(blocks);
    if (!patched) {
      const { scrollTop } = this.container;
      this.#empty();
      this.#append(blocks);
      if (this.container.scrollTop !== scrollTop) this.container.scrollTop = scrollTop;
    }
    this.#syncFrontMatter(frontMatterHtml);
    this.#settle();
    return patched ? 'patched' : 'repainted';
  }

  /** NOTE: 代わりに表示する要素は、DOM から外すとフォーカスと変換中の文字を失うため残す。 */
  #empty(): void {
    const held = this.#held?.element;
    if (!held) {
      this.clear();
      return;
    }
    while (held.previousSibling) held.previousSibling.remove();
    while (held.nextSibling) held.nextSibling.remove();
    this.#placed = [];
  }

  /** 範囲の中のブロックを隠し、`element` をその位置に合わせる。`element` は動かさず、間にあるノードを動かす。 */
  #settle(): void {
    const held = this.#held;
    const content = this.#content;
    if (held === null || content === null) return;

    const { start, end } = held.lines();
    for (const element of this.#covered) element.removeAttribute(COVERED);
    this.#covered = [];
    const frontMatter = start === 0 ? (this.#frontMatter?.element ?? null) : null;
    if (frontMatter !== null) this.#covered.push(frontMatter);
    let target: ChildNode | null = null;
    for (const [index, { blocks, head }] of this.#placed.entries()) {
      const line = firstLineOf(blocks) ?? (frontMatter === null ? 0 : end + 1);
      if (line >= start) target ??= head;
      if (line > end) break;
      const next = this.#placed[index + 1];
      if (next !== undefined && (firstLineOf(next.blocks) ?? 0) <= start) continue;
      this.#covered.push(...this.#elementsIn(index, start, end));
    }
    for (const element of this.#covered) element.setAttribute(COVERED, '');

    const { element } = held;
    if (element.parentNode !== content) {
      if (target === null) content.append(element);
      else target.before(element);
      return;
    }
    const follows =
      target === null || (element.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    if (follows) {
      while (element.nextSibling !== target && element.nextSibling !== null) element.before(element.nextSibling);
      return;
    }
    const between: ChildNode[] = [];
    for (let node = target; node !== null && node !== element; node = node.nextSibling) between.push(node);
    element.after(...between);
  }

  /** 範囲の外の行も含むブロックでは、範囲の中の行を描画した要素だけを返す。 */
  #elementsIn(index: number, start: number, end: number): Element[] {
    const isInside = (line: number): boolean => line >= start && line <= end;
    const elements = this.#nodesOf(index).filter((node) => node instanceof Element);
    if (linesOf(this.#placed[index]?.blocks ?? []).every(isInside)) return elements;
    return elements
      .flatMap((element) => [element, ...element.querySelectorAll('[data-line]')])
      .filter((element) => element.hasAttribute('data-line') && isInside(Number(element.getAttribute('data-line'))));
  }

  #ensureContent(): HTMLElement {
    if (this.#content === null) {
      // `ch` をここでだけ計算し、見出しの文字サイズで列幅が変わらないようにする。
      this.#content = document.createElement('div');
      this.#content.className = 'mx-content';
      this.container.append(this.#content);
    }
    return this.#content;
  }

  #append(blocks: readonly string[]): void {
    if (blocks.length === 0) return;
    const content = this.#ensureContent();
    const fragment = toFragment(blocks.join(''));
    this.#placed = [...this.#placed, ...place(fragment, blocks)];
    content.append(fragment);
  }

  #appendInIdle(blocks: readonly string[], from: number): Promise<boolean> {
    if (from >= blocks.length) return Promise.resolve(true);

    const own = {};
    this.#running = own;
    return new Promise((resolve) => {
      let at = from;
      const step = (deadline: IdleDeadline): void => {
        if (this.#running !== own) {
          resolve(false);
          return;
        }
        do {
          this.#append(blocks.slice(at, at + CHUNK_BLOCKS));
          at += CHUNK_BLOCKS;
        } while (at < blocks.length && (deadline.timeRemaining() > 4 || deadline.didTimeout));
        this.#settle();

        if (at < blocks.length) {
          requestIdle(step);
          return;
        }
        this.#running = null;
        resolve(true);
      };
      requestIdle(step);
    });
  }

  #tryPatch(blocks: readonly string[]): boolean {
    const content = this.#content;
    const placed = this.#placed;
    if (content === null || blocks.length === 0) return false;

    let head = 0;
    let from = 0;
    for (; head < placed.length && this.#keep(head, blocks, from); head++) from += placed[head]?.blocks.length ?? 0;

    let tail = placed.length;
    let to = blocks.length;
    // NOTE: 最後の `Placed` が閉じているかは DOM から判定できないため、閉じていなければ差し替えに含める。
    const last = placed.at(-1);
    if (last && head === placed.length && from < to && closedFragment(last.blocks.join('')) === null) {
      head--;
      from -= last.blocks.length;
    }
    for (; tail > head; tail--) {
      const start = to - (placed[tail - 1]?.blocks.length ?? 0);
      if (start < from || !this.#keep(tail - 1, blocks, start)) break;
      to = start;
    }

    // NOTE: 閉じていない生の HTML で終わると、後ろの要素を取り込むため全体を描画し直す。
    const changed = blocks.slice(from, to);
    const fragment = tail < placed.length ? closedFragment(changed.join('')) : toFragment(changed.join(''));
    if (fragment === null) return false;

    const fresh = changed.length === 0 ? [] : place(fragment, changed);
    for (let index = head; index < tail; index++) for (const node of this.#nodesOf(index)) node.remove();
    content.insertBefore(fragment, placed[tail]?.head ?? null);
    this.#placed = [...placed.slice(0, head), ...fresh, ...placed.slice(tail)];
    return true;
  }

  #nodesOf(index: number): ChildNode[] {
    const end = this.#placed[index + 1]?.head ?? null;
    const nodes: ChildNode[] = [];
    for (let node = this.#placed[index]?.head ?? null; node !== null && node !== end; node = node.nextSibling) {
      if (node !== this.#held?.element) nodes.push(node);
    }
    return nodes;
  }

  /** `at` からのブロックと行番号以外が同じなら、`data-line` を書き換えて残す。 */
  #keep(index: number, blocks: readonly string[], at: number): boolean {
    const old = this.#placed[index];
    if (!old || at + old.blocks.length > blocks.length) return false;

    const next = blocks.slice(at, at + old.blocks.length);
    if (next.every((block, offset) => block === old.blocks[offset])) return true;

    const after = next.join('');
    if (withoutLines(old.blocks.join('')) !== withoutLines(after)) return false;

    const lines = Array.from(after.matchAll(LINE_ATTR), (match) => match[2] ?? '');
    const elements = this.#nodesOf(index).flatMap((node) => {
      if (!(node instanceof Element)) return [];
      const inner = [...node.querySelectorAll('[data-line]')];
      return node.hasAttribute('data-line') ? [node, ...inner] : inner;
    });
    if (elements.length !== lines.length) return false;

    for (const [offset, element] of elements.entries()) element.setAttribute('data-line', lines[offset] ?? '');
    old.blocks = next;
    return true;
  }

  /** NOTE: 要素の中身はハイライトで書き換わるため、元の HTML で比べる。 */
  #syncFrontMatter(html: string | null): void {
    if ((this.#frontMatter?.html ?? null) === html) return;
    this.#frontMatter?.element?.remove();
    this.#frontMatter = null;
    if (html === null) return;

    const fragment = toFragment(html);
    this.#frontMatter = { html, element: fragment.firstElementChild };
    this.container.prepend(fragment);
  }
}

const COVERED = 'data-mx-covered';

const LINE_ATTR = /(\sdata-line=")(\d+)"/g;
const HEAD_LINE = /\sdata-line="(\d+)"/;

/** 先頭の要素に行番号が無ければ `null` を返す。 */
function firstLineOf([first = '']: readonly string[]): number | null {
  return LINE_HEAD.test(first) ? Number(HEAD_LINE.exec(first)?.[1]) : null;
}

function linesOf(blocks: readonly string[]): number[] {
  return blocks.flatMap((block) => Array.from(block.matchAll(LINE_ATTR), (match) => Number(match[2])));
}

function withoutLines(html: string): string {
  return html.replaceAll(LINE_ATTR, '$1"');
}

/** `fragment` のノードを、`data-line` をもとに `blocks` へ対応付ける。対応が取れない部分があれば、全体を 1 つにまとめる。 */
function place(fragment: DocumentFragment, blocks: readonly string[]): Placed[] {
  const starts: { at: number; head: ChildNode }[] = [];
  let cursor = 0;

  for (const node of fragment.childNodes) {
    const line = node instanceof Element ? node.getAttribute('data-line') : null;
    if (line === null) {
      if (cursor > 0) continue;
      if (LINE_HEAD.test(blocks[0] ?? '')) return [{ blocks, head: marker(fragment) }];
      cursor = 1;
      continue;
    }
    while (cursor < blocks.length && HEAD_LINE.exec(blocks[cursor] ?? '')?.[1] !== line) cursor++;
    if (cursor >= blocks.length) return [{ blocks, head: marker(fragment) }];
    starts.push({ at: cursor, head: node });
    cursor++;
  }

  if (starts[0]?.at !== 0) starts.unshift({ at: 0, head: marker(fragment) });
  return starts.map(({ at, head }, index) => ({ blocks: blocks.slice(at, starts[index + 1]?.at), head }));
}

/** `data-line` の無い要素は後処理で別の要素に置き換わることがあるため、空のテキストを先頭の目印にする。 */
function marker(fragment: DocumentFragment): ChildNode {
  const text = document.createTextNode('');
  fragment.prepend(text);
  return text;
}

const PROBE = 'data-mx-probe';

/** 閉じていない HTML を検出するため、末尾に `<div>` を足して解析し、トップレベルの最後に来るかで判定する。 */
function closedFragment(html: string): DocumentFragment | null {
  const fragment = toFragment(`${html}<div ${PROBE}></div>`);
  const last = fragment.lastChild;
  if (!(last instanceof Element) || !last.hasAttribute(PROBE)) return null;
  last.remove();
  return fragment;
}

function toFragment(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = sanitize(html);
  return template.content;
}
