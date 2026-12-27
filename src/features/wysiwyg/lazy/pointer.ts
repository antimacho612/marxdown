import type { monaco } from '@/features/editor/lazy/monaco';

import { sourceOffset } from './caret';
import { regionOfNode, type Region } from './regions';

/** クリックした場所。描画し直しても使えるよう、要素とその中の文字の位置で持つ。 */
export interface Hit {
  target: Element;
  y: number;
  /** クリックした文字を含み、行番号を持つ最も内側の要素。 */
  text: { element: Element; rendered: string; offset: number } | null;
}

export function hitOf(event: MouseEvent, target: Element): Hit {
  const element = target.closest('[data-line]');
  const caret = element === null ? null : caretFromPoint(event.clientX, event.clientY);
  if (element === null || caret === null || !element.contains(caret.node)) {
    return { target, y: event.clientY, text: null };
  }
  const before = document.createRange();
  before.setStart(element, 0);
  before.setEnd(caret.node, caret.offset);
  const text = { element, rendered: element.textContent ?? '', offset: before.toString().length };
  return { target, y: event.clientY, text };
}

/** クリックした場所の範囲と、その中のカーソルの位置を返す。 */
export function locateHit(
  container: HTMLElement,
  model: monaco.editor.ITextModel,
  regions: readonly Region[],
  { target, y, text }: Hit,
): { region: Region; position: monaco.IPosition } | null {
  const content = container.querySelector('.mx-content');
  const isFrontMatter = target !== container && target.isConnected && content?.contains(target) !== true;
  const isBlock = !isFrontMatter && target !== container && target !== content && target.isConnected;
  const node = isBlock ? target : isFrontMatter ? null : nearestChild(content, y);

  const region = isFrontMatter ? regions[0] : node === null ? regions.at(-1) : regionOfNode(regions, node);
  if (region === undefined) return null;
  if (node === null && !isFrontMatter) return { region, position: endOf(model, region) };

  const start = { lineNumber: region.start, column: 1 };
  if (text === null || !text.element.isConnected) return { region, position: start };
  const line = Number(text.element.getAttribute('data-line')) + 1;
  if (line < region.start || line > region.end) return { region, position: start };

  const { lineNumber, column } = endOf(model, region);
  const source = model.getValueInRange({
    startLineNumber: line,
    startColumn: 1,
    endLineNumber: lineNumber,
    endColumn: column,
  });
  const offset = sourceOffset(source, text.rendered, text.offset);
  return { region, position: model.getPositionAt(model.getOffsetAt({ lineNumber: line, column: 1 }) + offset) };
}

export function endOf(model: monaco.editor.ITextModel, { end }: Region): monaco.IPosition {
  return { lineNumber: end, column: model.getLineMaxColumn(end) };
}

/** 余白をクリックしたときの、その高さより下にある最初の要素を返す。 */
function nearestChild(content: Element | null, y: number): Element | null {
  const children = [...(content?.children ?? [])];
  return (
    children.find((child) => child.getClientRects().length > 0 && child.getBoundingClientRect().bottom >= y) ?? null
  );
}

/** NOTE: WebKit には `caretPositionFromPoint` が無い版がある。 */
function caretFromPoint(x: number, y: number): { node: Node; offset: number } | null {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    return position === null ? null : { node: position.offsetNode, offset: position.offset };
  }
  const range = document.caretRangeFromPoint(x, y);
  return range === null ? null : { node: range.startContainer, offset: range.startOffset };
}
