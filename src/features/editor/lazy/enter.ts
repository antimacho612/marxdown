/**
 * `onEnterRules` は固定文字列しか挿入できず、次の番号を計算できないため自作する（ADR-0009）。
 * 後続の項目の番号は変更しない（N-CMP-03）。
 */
import { byRange, lineInfo, offsetRange, type MarkdownEdit } from './edits';
import type { monaco } from './monaco';

/** NOTE: `- [ ] ` は `- ` にも一致するため、箇条書きより先に判定する。 */
const TASK = /^([\t ]*)([-*+] )\[[ xX]\] (.*)$/;
const BULLET = /^([\t ]*)([-*+] )(.*)$/;
const ORDERED = /^([\t ]*)(\d+)([.)] )(.*)$/;
const QUOTE = /^([\t ]*)(> ?)(.*)$/;

interface Continuation {
  prefix: string;
  markerLength: number;
  empty: boolean;
}

export function continuationOf(text: string): Continuation | null {
  const task = TASK.exec(text);
  if (task) {
    const [, indent = '', bullet = '- ', body = ''] = task;
    return { prefix: `${indent}${bullet}[ ] `, markerLength: indent.length + bullet.length + 4, empty: body === '' };
  }

  const bullet = BULLET.exec(text);
  if (bullet) {
    const [, indent = '', marker = '- ', body = ''] = bullet;
    return { prefix: indent + marker, markerLength: indent.length + marker.length, empty: body === '' };
  }

  const ordered = ORDERED.exec(text);
  if (ordered) {
    const [, indent = '', number = '1', delimiter = '. ', body = ''] = ordered;
    const next = Number(number) + 1;
    return {
      prefix: `${indent}${String(next)}${delimiter}`,
      markerLength: indent.length + number.length + delimiter.length,
      empty: body === '',
    };
  }

  const quote = QUOTE.exec(text);
  if (quote) {
    const [, indent = '', marker = '> ', body = ''] = quote;
    return { prefix: indent + marker, markerLength: indent.length + marker.length, empty: body === '' };
  }

  return null;
}

function indentOf(text: string): string {
  return /^[\t ]*/.exec(text)?.[0] ?? '';
}

/** NOTE: 記法の途中や手前で継続すると `- - a` のように記法が重複するため、`null` を返して通常の改行にする。 */
function continuationAt(model: monaco.editor.ITextModel, offset: number): Continuation | null {
  const line = lineInfo(model, model.getPositionAt(offset).lineNumber);
  const continuation = continuationOf(line.text);
  if (!continuation || offset - line.from < continuation.markerLength) return null;
  return continuation;
}

export const continueList: MarkdownEdit = (model, selections) => {
  if (selections.length === 0) return null;

  const continuations = selections.map((selection) =>
    continuationAt(model, model.getOffsetAt(selection.getStartPosition())),
  );
  if (continuations.every((continuation) => continuation === null)) return null;

  return byRange(model, selections, ({ from, to }) => {
    const line = lineInfo(model, model.getPositionAt(from).lineNumber);
    const continuation = continuationAt(model, from);

    if (!continuation) {
      const insert = `\n${indentOf(line.text).slice(0, from - line.from)}`;
      return { edits: [{ from, to, text: insert }], select: { from: from + insert.length, to: from + insert.length } };
    }

    if (continuation.empty) {
      const lineEnd = line.from + line.text.length;
      return { edits: [{ from: line.from, to: lineEnd, text: '' }], select: { from: line.from, to: line.from } };
    }

    const insert = `\n${continuation.prefix}`;
    return { edits: [{ from, to, text: insert }], select: { from: from + insert.length, to: from + insert.length } };
  });
};

export const deleteMarkupBackward: MarkdownEdit = (model, selections) => {
  const main = selections[0];
  if (!main || selections.length !== 1 || !main.isEmpty()) return null;

  const line = lineInfo(model, main.startLineNumber);
  const continuation = continuationOf(line.text);
  if (!continuation) return null;

  const cursor = model.getOffsetAt(main.getPosition());
  if (cursor !== line.from + continuation.markerLength) return null;

  const from = line.from + indentOf(line.text).length;
  if (from >= cursor) return null;

  return {
    edits: [{ range: offsetRange(model, from, cursor), text: '' }],
    selectionOffsets: [{ from, to: from }],
  };
};
