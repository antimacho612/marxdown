/**
 * 位置は LF 基準の文字数（offset）で表す。
 * `null` を返すと、キーの既定動作へ渡す。
 */
import { monaco } from './monaco';

export interface OffsetRange {
  from: number;
  to: number;
}

export interface EditResult {
  edits: monaco.editor.IIdentifiedSingleEditOperation[];
  /** 省略すると、現在の選択が編集に応じて移動する。 */
  selectionOffsets?: OffsetRange[];
}

export type MarkdownEdit = (
  model: monaco.editor.ITextModel,
  selections: readonly monaco.Selection[],
) => EditResult | null;

export function offsetRange(model: monaco.editor.ITextModel, from: number, to: number): monaco.Range {
  return monaco.Range.fromPositions(model.getPositionAt(from), model.getPositionAt(to));
}

export function cursorAt(model: monaco.editor.ITextModel, offset: number): monaco.Selection {
  const at = model.getPositionAt(offset);
  return new monaco.Selection(at.lineNumber, at.column, at.lineNumber, at.column);
}

export function selectionAt(model: monaco.editor.ITextModel, from: number, to: number): monaco.Selection {
  const start = model.getPositionAt(from);
  const end = model.getPositionAt(to);
  return new monaco.Selection(start.lineNumber, start.column, end.lineNumber, end.column);
}

export function offsetsOf(
  model: monaco.editor.ITextModel,
  selection: monaco.Selection,
): { from: number; to: number; empty: boolean } {
  const from = model.getOffsetAt(selection.getStartPosition());
  const to = model.getOffsetAt(selection.getEndPosition());
  return { from, to, empty: from === to };
}

export function textAt(model: monaco.editor.ITextModel, from: number, to: number): string {
  const length = model.getValueLength();
  const start = Math.max(0, Math.min(length, from));
  const end = Math.max(start, Math.min(length, to));
  if (start === end) return '';
  return model.getValueInRange(offsetRange(model, start, end));
}

export interface LineInfo {
  number: number;
  text: string;
  from: number;
}

export function lineInfo(model: monaco.editor.ITextModel, lineNumber: number): LineInfo {
  return {
    number: lineNumber,
    text: model.getLineContent(lineNumber),
    from: model.getOffsetAt({ lineNumber, column: 1 }),
  };
}

export function selectedLines(model: monaco.editor.ITextModel, selections: readonly monaco.Selection[]): LineInfo[] {
  const numbers = new Set<number>();

  for (const selection of selections) {
    const first = selection.startLineNumber;
    const last = selection.endLineNumber;
    for (let n = first; n <= last; n++) numbers.add(n);
  }

  return [...numbers].toSorted((a, b) => a - b).map((n) => lineInfo(model, n));
}

interface RangeResult {
  edits: { from: number; to: number; text: string }[];
  select: OffsetRange;
}

/** NOTE: 複数カーソルでは、手前の編集で増えた文字数だけ後ろの選択がずれる。 */
export function byRange(
  model: monaco.editor.ITextModel,
  selections: readonly monaco.Selection[],
  build: (range: { from: number; to: number; empty: boolean }) => RangeResult,
): EditResult {
  const ordered = selections.map((selection) => offsetsOf(model, selection)).toSorted((a, b) => a.from - b.from);

  const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];
  const selectionOffsets: OffsetRange[] = [];
  let shift = 0;

  for (const range of ordered) {
    const result = build(range);

    let growth = 0;
    for (const edit of result.edits) {
      edits.push({ range: offsetRange(model, edit.from, edit.to), text: edit.text });
      growth += edit.text.length - (edit.to - edit.from);
    }

    selectionOffsets.push({ from: result.select.from + shift, to: result.select.to + shift });
    shift += growth;
  }

  return { edits, selectionOffsets };
}

export function runEdit(editor: monaco.editor.ICodeEditor, edit: MarkdownEdit, source: string): boolean {
  const model = editor.getModel();
  if (!model || editor.getOption(monaco.editor.EditorOption.readOnly)) return false;

  const result = edit(model, editor.getSelections() ?? []);
  if (!result || result.edits.length === 0) return false;

  const after = result.selectionOffsets;
  editor.executeEdits(
    source,
    result.edits,
    after ? () => after.map((range) => selectionAt(model, range.from, range.to)) : undefined,
  );
  const position = editor.getPosition();
  if (position) editor.revealPositionInCenterIfOutsideViewport(position);
  return true;
}
