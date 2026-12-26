/**
 * NOTE: `|` を含むだけの行は表と見なさない。
 * コードブロック内の `a || b` で `Tab` がセルの移動になるのを防ぐ。
 */
import { lineInfo, offsetRange, type MarkdownEdit } from './edits';
import { monaco } from './monaco';

const DELIMITER_CELL = /^\s*:?-+:?\s*$/;

/** 表示幅が 2 桁の文字。 */
const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/;

function widthOf(text: string): number {
  let width = 0;
  for (const ch of text) width += WIDE.test(ch) ? 2 : 1;
  return width;
}

interface CellRange {
  from: number;
  to: number;
}

function pipePositions(text: string): number[] {
  const positions: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === '|') positions.push(i);
  }
  return positions;
}

/**
 * 表の行でなければ空を返す。
 * 両端の `|` は省略できる（GFM）。
 */
function cellRanges(text: string): CellRange[] {
  const pipes = pipePositions(text);
  const first = pipes[0];
  const last = pipes.at(-1);
  if (first === undefined || last === undefined) return [];

  const ranges: CellRange[] = [];
  if (text.slice(0, first).trim() !== '') ranges.push({ from: 0, to: first });
  for (let i = 0; i < pipes.length - 1; i++) {
    ranges.push({ from: (pipes[i] ?? 0) + 1, to: pipes[i + 1] ?? 0 });
  }
  if (text.slice(last + 1).trim() !== '') ranges.push({ from: last + 1, to: text.length });

  return ranges;
}

function isDelimiterRow(text: string): boolean {
  const cells = cellRanges(text);
  if (cells.length === 0) return false;
  return cells.every((cell) => DELIMITER_CELL.test(text.slice(cell.from, cell.to)));
}

/** 行番号は 1 始まりで、両端を含む。 */
interface TableBlock {
  first: number;
  last: number;
}

function tableAt(model: monaco.editor.ITextModel, lineNumber: number): TableBlock | null {
  const total = model.getLineCount();
  const hasPipe = (n: number) => cellRanges(model.getLineContent(n)).length > 0;
  if (!hasPipe(lineNumber)) return null;

  let first = lineNumber;
  while (first > 1 && hasPipe(first - 1)) first--;

  let last = lineNumber;
  while (last < total && hasPipe(last + 1)) last++;

  for (let n = first; n <= last; n++) {
    if (isDelimiterRow(model.getLineContent(n))) return { first, last };
  }
  return null;
}

function cellIndexAt(cells: CellRange[], column: number): number {
  return cells.findIndex((cell) => column >= cell.from && column <= cell.to);
}

/** NOTE: 空のセルで両側から空白を削ると範囲が交差するため、区切り記号の直後に置く。 */
function contentRange(text: string, cell: CellRange): CellRange {
  const raw = text.slice(cell.from, cell.to);
  if (raw.trim() === '') {
    const at = Math.min(cell.from + 1, cell.to);
    return { from: at, to: at };
  }
  const leading = raw.length - raw.trimStart().length;
  const trailing = raw.length - raw.trimEnd().length;
  return { from: cell.from + leading, to: cell.to - trailing };
}

function moveCell(editor: monaco.editor.ICodeEditor, step: 1 | -1): boolean {
  const model = editor.getModel();
  if (!model) return false;

  const selections = editor.getSelections() ?? [];
  const main = selections[0];
  if (selections.length !== 1 || !main) return false;

  const lineNumber = main.positionLineNumber;
  if (!tableAt(model, lineNumber)) return false;

  const text = model.getLineContent(lineNumber);
  const cells = cellRanges(text);
  const index = cellIndexAt(cells, main.positionColumn - 1);
  if (index === -1) return false;

  const next = index + step;
  if (next >= 0 && next < cells.length) {
    select(editor, lineNumber, contentRange(text, cells[next] ?? { from: 0, to: 0 }));
    return true;
  }

  return moveToAdjacentRow(editor, model, lineNumber, step);
}

function moveToAdjacentRow(
  editor: monaco.editor.ICodeEditor,
  model: monaco.editor.ITextModel,
  lineNumber: number,
  step: 1 | -1,
): boolean {
  const block = tableAt(model, lineNumber);
  if (!block) return false;

  for (let n = lineNumber + step; n >= block.first && n <= block.last; n += step) {
    const text = model.getLineContent(n);
    if (isDelimiterRow(text)) continue;

    const cells = cellRanges(text);
    const target = step === 1 ? cells[0] : cells.at(-1);
    if (!target) continue;

    select(editor, n, contentRange(text, target));
    return true;
  }
  return false;
}

/** NOTE: 移動を Undo の履歴に残さない。 */
function select(editor: monaco.editor.ICodeEditor, lineNumber: number, range: CellRange): void {
  const selection = new monaco.Selection(lineNumber, range.from + 1, lineNumber, range.to + 1);
  editor.setSelection(selection);
  editor.revealPositionInCenterIfOutsideViewport(selection.getPosition());
}

export function moveToNextCell(editor: monaco.editor.ICodeEditor): boolean {
  return moveCell(editor, 1);
}

export function moveToPreviousCell(editor: monaco.editor.ICodeEditor): boolean {
  return moveCell(editor, -1);
}

type Align = 'left' | 'center' | 'right' | 'none';

function alignOf(cell: string): Align {
  const trimmed = cell.trim();
  const left = trimmed.startsWith(':');
  const right = trimmed.endsWith(':');
  if (left && right) return 'center';
  if (left) return 'left';
  if (right) return 'right';
  return 'none';
}

function delimiterCell(align: Align, width: number): string {
  const colons = align === 'center' ? 2 : align === 'none' ? 0 : 1;
  const dashes = '-'.repeat(Math.max(1, width - colons));
  if (align === 'center') return `:${dashes}:`;
  if (align === 'left') return `:${dashes}`;
  if (align === 'right') return `${dashes}:`;
  return dashes;
}

function pad(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - widthOf(text)));
}

export const formatTable: MarkdownEdit = (model, selections) => {
  const main = selections[0];
  if (!main) return null;

  const block = tableAt(model, main.positionLineNumber);
  if (!block) return null;

  const rows: { line: number; cells: string[]; delimiter: boolean }[] = [];
  for (let n = block.first; n <= block.last; n++) {
    const text = model.getLineContent(n);
    const delimiter = isDelimiterRow(text);
    rows.push({
      line: n,
      cells: cellRanges(text).map((cell) => text.slice(cell.from, cell.to).trim()),
      delimiter,
    });
  }

  const columns = Math.max(...rows.map((row) => row.cells.length));
  const aligns: Align[] = Array.from({ length: columns }, () => 'none');
  for (const row of rows) {
    if (!row.delimiter) continue;
    for (const [i, cell] of row.cells.entries()) aligns[i] = alignOf(cell);
  }

  const widths = Array.from({ length: columns }, (_, i) =>
    Math.max(3, ...rows.filter((row) => !row.delimiter).map((row) => widthOf(row.cells[i] ?? ''))),
  );

  const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];
  for (const row of rows) {
    const cells = Array.from({ length: columns }, (_, i) =>
      row.delimiter ? delimiterCell(aligns[i] ?? 'none', widths[i] ?? 3) : pad(row.cells[i] ?? '', widths[i] ?? 3),
    );
    const formatted = `| ${cells.join(' | ')} |`;

    const line = lineInfo(model, row.line);
    if (line.text === formatted) continue;
    edits.push({ range: offsetRange(model, line.from, line.from + line.text.length), text: formatted });
  }

  if (edits.length === 0) return null;

  return { edits };
};
