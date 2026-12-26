/** NOTE: 本文内の検索やアンカーが壊れるため、仮想スクロールは使わない（ADR-0010）。 */
import { requestIdle, type IdleDeadline } from '@/lib/idle';
import { LINE_HEAD } from '@/markdown/protocol';
import { sanitize } from '@/markdown/sanitize';

export interface PaintResult {
  firstChunkAt: number;
  /** NOTE: 打ち切られた場合は解決しない。 */
  done: Promise<number>;
}

/** 止めないと、古いループが切り離されたツリーへ追記し続ける。 */
let running: { cancelled: boolean } | null = null;

/** DOM との対応が取れない場合は `null` にする。 */
let painted: { container: HTMLElement; blocks: readonly string[] } | null = null;

export function cancelPaint(): void {
  if (running) {
    running.cancelled = true;
    painted = null;
  }
  running = null;
}

export function paint(
  container: HTMLElement,
  chunks: string[],
  frontMatterHtml: string | null = null,
  blocks: readonly string[] | null = null,
): PaintResult {
  cancelPaint();
  container.replaceChildren();
  painted = blocks === null ? null : { container, blocks };

  if (frontMatterHtml !== null) container.append(frontMatterFragment(frontMatterHtml));

  const first = chunks[0];
  if (first === undefined) {
    const firstChunkAt = performance.now();
    return { firstChunkAt, done: Promise.resolve(firstChunkAt) };
  }

  // `ch` をここでだけ計算し、見出しの文字サイズで列幅が変わらないようにする。
  const content = document.createElement('div');
  content.className = 'mx-content';
  container.append(content);
  content.append(toFragment(first));
  const firstChunkAt = performance.now();

  const rest = chunks.slice(1);
  if (rest.length === 0) {
    return { firstChunkAt, done: Promise.resolve(firstChunkAt) };
  }

  const token = { cancelled: false };
  running = token;

  const done = new Promise<number>((resolve) => {
    let index = 0;
    const step = (deadline: IdleDeadline) => {
      if (token.cancelled) return;

      do {
        const chunk = rest[index];
        if (chunk === undefined) break;
        content.append(toFragment(chunk));
        index++;
      } while (index < rest.length && (deadline.timeRemaining() > 4 || deadline.didTimeout));

      if (index < rest.length) {
        requestIdle(step);
        return;
      }
      if (running === token) running = null;
      resolve(performance.now());
    };
    requestIdle(step);
  });

  return { firstChunkAt, done };
}

/** NOTE: 段階的に描画し直すと途中の高さが足りずスクロール位置が切り詰められるため、最後まで同期的に終える。 */
export function patch(
  container: HTMLElement,
  blocks: readonly string[],
  frontMatterHtml: string | null,
): 'patched' | 'repainted' {
  if (tryPatch(container, blocks)) {
    syncFrontMatter(container, frontMatterHtml);
    painted = { container, blocks };
    return 'patched';
  }

  const scrollTop = container.scrollTop;
  paint(container, blocks.length === 0 ? [] : [blocks.join('')], frontMatterHtml, blocks);
  // NOTE: 同じタスク内で入れ直すため、通常は位置が保たれる。
  if (container.scrollTop !== scrollTop) container.scrollTop = scrollTop;
  return 'repainted';
}

function tryPatch(container: HTMLElement, blocks: readonly string[]): boolean {
  const base = painted;
  if (base === null || base.container !== container || running !== null) return false;

  const old = base.blocks;
  const content = container.querySelector<HTMLElement>(':scope > .mx-content');
  if (!content || old.length === 0 || blocks.length === 0) return false;

  const segments = segmentsOf([...content.childNodes], old);
  if (segments === null) return false;

  const shift = blocks.length - old.length;
  let head = 0;
  while (head < segments.length && sameSegment(segments[head], old, blocks, 0)) head++;
  // NOTE: 最後のまとまりが閉じているかは DOM から判定できないため、閉じていなければ差し替えに含める。
  const last = segments.at(-1);
  const appended = head === segments.length && blocks.length > old.length;
  if (appended && last && closedFragment(old.slice(last.start).join('')) === null) head--;
  let tail = segments.length;
  const from = segments[head]?.start ?? old.length;
  while (tail > head) {
    const segment = segments[tail - 1];
    if (segment === undefined || segment.start + shift < from) break;
    if (!sameSegment(segment, old, blocks, shift)) break;
    tail--;
  }

  const to = (segments[tail]?.start ?? old.length) + shift;
  // NOTE: 閉じていない生の HTML で終わると、後ろの要素を取り込むため全体を描画し直す。
  const html = blocks.slice(from, to).join('');
  const fragment = tail < segments.length ? closedFragment(html) : toFragment(html);
  if (fragment === null) return false;

  const next = segments.slice(tail).find((segment) => segment.nodes.length > 0)?.nodes[0] ?? null;
  for (const segment of segments.slice(head, tail)) for (const node of segment.nodes) node.remove();
  if (next) next.before(fragment);
  else content.append(fragment);
  return true;
}

interface Segment {
  start: number;
  end: number;
  nodes: ChildNode[];
}

const LINE_ATTR = /(\sdata-line=")(\d+)"/g;
const HEAD_LINE = /\sdata-line="(\d+)"/;

/** 対応が取れなければ `null` を返す。 */
function segmentsOf(nodes: ChildNode[], blocks: readonly string[]): Segment[] | null {
  const segments: Segment[] = [];
  let current: Segment | null = null;
  let cursor = 0;

  for (const node of nodes) {
    const line = node.nodeType === Node.ELEMENT_NODE ? (node as Element).getAttribute('data-line') : null;
    if (line === null) {
      if (current === null) {
        // `blocks[0]` が `data-line` で始まるなら、その前にノードは無いはずである。
        if (LINE_HEAD.test(blocks[0] ?? '')) return null;
        current = { start: 0, end: 0, nodes: [] };
        segments.push(current);
        cursor = 1;
      }
      current.nodes.push(node);
      continue;
    }

    while (cursor < blocks.length && HEAD_LINE.exec(blocks[cursor] ?? '')?.[1] !== line) cursor++;
    if (cursor >= blocks.length) return null;
    if (current === null && cursor > 0) segments.push({ start: 0, end: 0, nodes: [] });
    current = { start: cursor, end: 0, nodes: [node] };
    segments.push(current);
    cursor++;
  }

  for (const [index, segment] of segments.entries()) segment.end = segments[index + 1]?.start ?? blocks.length;
  return segments;
}

/** 要素の数が合わなければ書き換えずに false を返し、まとまりごと差し替えさせる。 */
function sameSegment(
  segment: Segment | undefined,
  old: readonly string[],
  blocks: readonly string[],
  shift: number,
): boolean {
  if (segment === undefined) return false;
  const start = segment.start + shift;
  const end = segment.end + shift;
  if (start < 0 || end > blocks.length) return false;

  const before = old.slice(segment.start, segment.end).join('');
  const after = blocks.slice(start, end).join('');
  if (before === after) return true;
  if (before.replaceAll(LINE_ATTR, '$1"') !== after.replaceAll(LINE_ATTR, '$1"')) return false;

  const lines = Array.from(after.matchAll(LINE_ATTR), (match) => match[2] ?? '');
  const elements = segment.nodes.flatMap((node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    const element = node as Element;
    const inner = [...element.querySelectorAll('[data-line]')];
    return element.hasAttribute('data-line') ? [element, ...inner] : inner;
  });
  if (elements.length !== lines.length) return false;

  for (const [index, element] of elements.entries()) element.setAttribute('data-line', lines[index] ?? '');
  return true;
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

/** NOTE: 要素の中身はハイライトで書き換わるため、元の HTML で比べる。 */
const frontMatterSources = new WeakMap<Element, string>();

function syncFrontMatter(container: HTMLElement, frontMatterHtml: string | null): void {
  const current = container.querySelector<HTMLElement>(':scope > .mx-front-matter');
  if (current && frontMatterSources.get(current) === frontMatterHtml) return;
  current?.remove();
  if (frontMatterHtml !== null) container.prepend(frontMatterFragment(frontMatterHtml));
}

function frontMatterFragment(frontMatterHtml: string): DocumentFragment {
  const fragment = toFragment(frontMatterHtml);
  const element = fragment.firstElementChild;
  if (element) frontMatterSources.set(element, frontMatterHtml);
  return fragment;
}

function toFragment(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = sanitize(html);
  return template.content;
}
