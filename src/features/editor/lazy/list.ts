/** Monaco の `Tab` は一律に `tabSize` だけ下げるが、CommonMark では親の本文の桁まで下げないと入れ子にならない。 */
import { offsetRange, selectedLines, type MarkdownEdit } from './edits';
import type { monaco } from './monaco';

const TASK = /^[\t ]*[-*+] +\[[ xX]\] +/;
const BULLET = /^([\t ]*)([-*+] +)/;
const ORDERED = /^([\t ]*)\d+[.)] +/;
const QUOTE = /^[\t ]*(> ?)/;

/** NOTE: `- [ ] ` の下は `- ` と同じ 2 文字で入れ子になる。 */
export function stepOf(text: string): number | null {
  const bullet = BULLET.exec(text);
  if (TASK.test(text) && bullet) return (bullet[2] ?? '- ').length;

  const ordered = ORDERED.exec(text);
  if (ordered) return ordered[0].length - (ordered[1] ?? '').length;

  if (bullet) return (bullet[2] ?? '- ').length;

  const quote = QUOTE.exec(text);
  if (quote) return (quote[1] ?? '> ').length;

  return null;
}

function stepFor(lines: { text: string }[]): string | null {
  for (const line of lines) {
    const step = stepOf(line.text);
    if (step !== null) return ' '.repeat(step);
  }
  return null;
}

export const indentList: MarkdownEdit = (model, selections) => {
  const lines = selectedLines(model, selections);
  const step = stepFor(lines);
  if (step === null) return null;

  const edits: monaco.editor.IIdentifiedSingleEditOperation[] = lines
    .filter((line) => line.text !== '')
    .map((line) => ({ range: offsetRange(model, line.from, line.from), text: step }));

  if (edits.length === 0) return null;
  return { edits };
};

export const outdentList: MarkdownEdit = (model, selections) => {
  const lines = selectedLines(model, selections);
  const step = stepFor(lines);
  if (step === null) return null;

  const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];
  for (const line of lines) {
    const indent = /^[\t ]*/.exec(line.text)?.[0] ?? '';
    if (indent === '') continue;
    const remove = indent.startsWith('\t') ? 1 : Math.min(step.length, indent.length);
    edits.push({ range: offsetRange(model, line.from, line.from + remove), text: '' });
  }

  if (edits.length === 0) return null;
  return { edits };
};
