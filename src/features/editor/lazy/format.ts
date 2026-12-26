import { byRange, lineInfo, offsetRange, offsetsOf, selectedLines, textAt, type MarkdownEdit } from './edits';
import type { monaco } from './monaco';

interface Wrap {
  marker: string;
  /** NOTE: `**bold**` への斜体で太字の記号を取り除かないよう、CommonMark と同じく連続数で見分ける。 */
  present: (run: number) => boolean;
}

const BOLD: Wrap = { marker: '**', present: (run) => run >= 2 };
const ITALIC: Wrap = { marker: '*', present: (run) => run % 2 === 1 };
const STRIKETHROUGH: Wrap = { marker: '~~', present: (run) => run >= 2 };
const CODE: Wrap = { marker: '`', present: (run) => run === 1 };

function runBefore(model: monaco.editor.ITextModel, pos: number, char: string, limit: number): number {
  const text = textAt(model, pos - limit, pos);
  let run = 0;
  while (run < text.length && text.at(-1 - run) === char) run++;
  return run;
}

function runAfter(model: monaco.editor.ITextModel, pos: number, char: string, limit: number): number {
  const text = textAt(model, pos, pos + limit);
  let run = 0;
  while (run < text.length && text[run] === char) run++;
  return run;
}

function toggleWrap({ marker, present }: Wrap): MarkdownEdit {
  const char = marker[0] ?? '';
  const width = marker.length;

  return (model, selections) =>
    byRange(model, selections, ({ from, to, empty }) => {
      const length = to - from;

      if (length >= width * 2) {
        const inner = Math.floor(length / 2);
        const left = runAfter(model, from, char, inner);
        const right = runBefore(model, to, char, inner);
        if (present(left) && present(right)) {
          return {
            edits: [
              { from, to: from + width, text: '' },
              { from: to - width, to, text: '' },
            ],
            select: { from, to: to - width * 2 },
          };
        }
      }

      const outerLeft = runBefore(model, from, char, width);
      const outerRight = runAfter(model, to, char, width);
      if (present(outerLeft) && present(outerRight) && outerLeft >= width && outerRight >= width) {
        return {
          edits: [
            { from: from - width, to: from, text: '' },
            { from: to, to: to + width, text: '' },
          ],
          select: { from: from - width, to: to - width },
        };
      }

      return {
        edits: [
          { from, to: from, text: marker },
          { from: to, to, text: marker },
        ],
        select: empty ? { from: from + width, to: from + width } : { from: from + width, to: to + width },
      };
    });
}

export const toggleBold = toggleWrap(BOLD);
export const toggleItalic = toggleWrap(ITALIC);
export const toggleStrikethrough = toggleWrap(STRIKETHROUGH);
export const toggleInlineCode = toggleWrap(CODE);

export const insertLink: MarkdownEdit = (model, selections) =>
  byRange(model, selections, ({ from, to, empty }) => {
    const text = textAt(model, from, to);
    const at = from + (empty ? 1 : text.length + 3);
    return {
      edits: [{ from, to, text: `[${text}]()` }],
      select: { from: at, to: at },
    };
  });

/** NOTE: `- [ ] ` は `- ` にも一致するため、箇条書きより先に判定する。 */
const TASK = /^(\s*)[-*+] +\[[ xX]\] +/;
const BULLET = /^(\s*)[-*+] +/;
const ORDERED = /^(\s*)\d+[.)] +/;
const QUOTE = /^(\s*)> ?/;
const HEADING = /^(\s*)#{1,6} +/;

function prefixLength(text: string, pattern: RegExp): number {
  return pattern.exec(text)?.[0].length ?? 0;
}

/** NOTE: 行全体を差し替えるとカーソルが行頭へ移動するため、記法の部分だけを変える。 */
function lineCommand(
  build: (line: { from: number; text: string }, index: number) => { from: number; to: number; text: string } | null,
): MarkdownEdit {
  return (model, selections) => {
    const lines = selectedLines(model, selections);
    const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];

    for (const [index, line] of lines.entries()) {
      const change = build(line, index);
      if (change !== null) edits.push({ range: offsetRange(model, change.from, change.to), text: change.text });
    }

    if (edits.length === 0) return null;
    return { edits };
  };
}

function stripMarkers(text: string): { indent: string; body: string } {
  const indent = /^[\t ]*/.exec(text)?.[0] ?? '';
  let body = text.slice(indent.length);

  // 引用の中のリスト（`> - a`）のように記法が重なることがあるため、繰り返す。
  for (;;) {
    let length = 0;
    for (const pattern of [TASK, BULLET, ORDERED, QUOTE, HEADING]) {
      length = Math.max(length, prefixLength(body, pattern));
    }
    if (length === 0) break;
    body = body.slice(length);
  }

  return { indent, body };
}

function toggleLinePrefix(pattern: RegExp, prefixOf: (index: number) => string): MarkdownEdit {
  return (model, selections) => {
    const lines = selectedLines(model, selections);
    if (lines.length === 0) return null;

    const remove = lines.every((line) => pattern.test(line.text));
    const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];

    for (const [index, line] of lines.entries()) {
      const { indent, body } = stripMarkers(line.text);
      const to = line.from + line.text.length - body.length;
      const insert = remove ? indent : indent + prefixOf(index);
      if (insert === line.text.slice(0, to - line.from)) continue;
      edits.push({ range: offsetRange(model, line.from, to), text: insert });
    }

    if (edits.length === 0) return null;
    return { edits };
  };
}

export const toggleBulletList = toggleLinePrefix(BULLET, () => '- ');

/** 選択していない後続の行は採番し直さない（N-CMP-03）。 */
export const toggleOrderedList = toggleLinePrefix(ORDERED, (index) => `${index + 1}. `);

export const toggleBlockquote = toggleLinePrefix(QUOTE, () => '> ');

export function setHeading(level: number): MarkdownEdit {
  return lineCommand((line) => {
    const { indent, body } = stripMarkers(line.text);
    if (body === '') return null;

    const to = line.from + line.text.length - body.length;
    const insert = level === 0 ? indent : `${indent}${'#'.repeat(level)} `;
    if (insert === line.text.slice(0, to - line.from)) return null;
    return { from: line.from, to, text: insert };
  });
}

export const toggleTaskCheck = lineCommand((line) => {
  const matched = /^(\s*[-*+] +\[)([ xX])\] +/.exec(line.text);
  if (!matched) return null;

  const at = line.from + (matched[1]?.length ?? 0);
  return { from: at, to: at + 1, text: matched[2] === ' ' ? 'x' : ' ' };
});

const FENCE = '```';

export const toggleCodeBlock: MarkdownEdit = (model, selections) => {
  const main = selections[0];
  if (!main) return null;

  const { from, to, empty } = offsetsOf(model, main);
  const first = lineInfo(model, main.startLineNumber);
  const last = lineInfo(model, main.endLineNumber);
  const lastEnd = last.from + last.text.length;

  const above = first.number > 1 ? lineInfo(model, first.number - 1) : null;
  const below = last.number < model.getLineCount() ? lineInfo(model, last.number + 1) : null;
  if (above?.text.startsWith(FENCE) === true && below?.text.startsWith(FENCE) === true) {
    return {
      edits: [
        { range: offsetRange(model, above.from, first.from), text: '' },
        { range: offsetRange(model, lastEnd, below.from + below.text.length), text: '' },
      ],
    };
  }

  if (empty && first.text === '') {
    const at = first.from + FENCE.length + 1;
    return {
      edits: [{ range: offsetRange(model, first.from, first.from), text: `${FENCE}\n\n${FENCE}` }],
      selectionOffsets: [{ from: at, to: at }],
    };
  }

  return {
    edits: [
      { range: offsetRange(model, first.from, first.from), text: `${FENCE}\n` },
      { range: offsetRange(model, lastEnd, lastEnd), text: `\n${FENCE}` },
    ],
    selectionOffsets: [{ from: from + FENCE.length + 1, to: to + FENCE.length + 1 }],
  };
};
