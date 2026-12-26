import { offsetsOf, runEdit, selectionAt, type MarkdownEdit } from '@/features/editor/lazy/edits';
import { monaco } from '@/features/editor/lazy/monaco';

import { parseMarks, printMarks, type MarkedRange } from './marks';

let editor: monaco.editor.IStandaloneCodeEditor | null = null;

function harnessEditor(): monaco.editor.IStandaloneCodeEditor {
  if (editor) return editor;

  const host = document.createElement('div');
  document.body.append(host);

  editor = monaco.editor.create(host, {
    value: '',
    language: 'markdown',
    automaticLayout: false,
    overviewRulerLanes: 0,
    minimap: { enabled: false },
  });
  return editor;
}

function currentModel(): monaco.editor.ITextModel {
  const model = harnessEditor().getModel();
  if (!model) throw new Error('ハーネスのモデルが無い');
  return model;
}

function apply(edit: MarkdownEdit, doc: string, ranges: readonly MarkedRange[]): string | null {
  const target = harnessEditor();
  const model = currentModel();

  model.setValue(doc);
  model.setEOL(monaco.editor.EndOfLineSequence.LF);
  target.setSelections(ranges.map((range) => selectionAt(model, range.from, range.to)));

  if (!runEdit(target, edit, 'test')) return null;

  const after = (target.getSelections() ?? []).map((selection) => offsetsOf(model, selection));
  return printMarks(model.getValue(monaco.editor.EndOfLinePreference.LF), after);
}

/** 処理しなかったときは `null` を返す。 */
export function run(edit: MarkdownEdit, source: string): string | null {
  const { doc, ranges } = parseMarks(source);
  return apply(edit, doc, ranges);
}

export function runAt(edit: MarkdownEdit, doc: string, ranges: number[][]): string | null {
  const marked = ranges.map(([from, to]) => ({ from: from ?? 0, to: to ?? from ?? 0 }));
  return apply(edit, doc, marked);
}

export function runTextAt(edit: MarkdownEdit, doc: string, cursor: number): string | null {
  const target = harnessEditor();
  const model = currentModel();

  model.setValue(doc);
  model.setEOL(monaco.editor.EndOfLineSequence.LF);
  target.setSelections([selectionAt(model, cursor, cursor)]);

  if (!runEdit(target, edit, 'test')) return null;
  return model.getValue(monaco.editor.EndOfLinePreference.LF);
}

/** 処理しなかったときは `null` を返す。 */
export function runMoveAt(
  move: (editor: monaco.editor.ICodeEditor) => boolean,
  doc: string,
  cursor: number,
): { from: number; to: number; text: string } | null {
  const target = harnessEditor();
  const model = currentModel();

  model.setValue(doc);
  model.setEOL(monaco.editor.EndOfLineSequence.LF);
  target.setSelections([selectionAt(model, cursor, cursor)]);

  if (!move(target)) return null;

  const selection = (target.getSelections() ?? [])[0];
  if (!selection) return null;
  const { from, to } = offsetsOf(model, selection);
  return { from, to, text: model.getValueInRange(selection) };
}
