/** Monaco は隠した行へカーソルを進めず、隠した行を消すことがあるため、ブロックの端のキーだけを置き換える（ADR-0030）。 */
import { currentEditScope } from '@/features/editor/lazy/editor';
import { monaco } from '@/features/editor/lazy/monaco';

const { KeyCode, KeyMod } = monaco;

type Editor = monaco.editor.IStandaloneCodeEditor;
export type Side = 'previous' | 'next';

export interface BlockActions {
  /** 隣のブロックへ移る。`keepColumn` なら横の位置を保ち、そうでなければ隣り合う端に置く。 */
  step: (side: Side, keepColumn: boolean) => void;
  /** 隣のブロックも編集する範囲に加え、その後に `command` を実行する。 */
  extend: (side: Side, command?: string) => void;
  goToEdge: (edge: 'first' | 'last') => void;
  scrollPage: (direction: 1 | -1) => void;
  leave: () => void;
}

const KEYS: { keys: number[]; when: string; run: (actions: BlockActions) => void }[] = [
  { keys: [KeyCode.UpArrow], when: 'mxBlockTop', run: ({ step }) => step('previous', true) },
  { keys: [KeyCode.DownArrow], when: 'mxBlockBottom', run: ({ step }) => step('next', true) },
  {
    keys: [KeyCode.LeftArrow],
    when: 'mxBlockStart && !editorHasSelection',
    run: ({ step }) => step('previous', false),
  },
  { keys: [KeyCode.RightArrow], when: 'mxBlockEnd && !editorHasSelection', run: ({ step }) => step('next', false) },
  {
    keys: [KeyCode.Backspace, KeyMod.CtrlCmd | KeyCode.Backspace, KeyMod.Alt | KeyCode.Backspace],
    when: 'mxBlockStart && !editorHasSelection',
    run: ({ extend }) => extend('previous'),
  },
  {
    keys: [KeyCode.Delete, KeyMod.CtrlCmd | KeyCode.Delete, KeyMod.Alt | KeyCode.Delete],
    when: 'mxBlockEnd && !editorHasSelection',
    run: ({ extend }) => extend('next'),
  },
  {
    keys: [KeyMod.Shift | KeyCode.UpArrow],
    when: 'mxBlockTop',
    run: ({ extend }) => extend('previous', 'cursorUpSelect'),
  },
  {
    keys: [KeyMod.Shift | KeyCode.DownArrow],
    when: 'mxBlockBottom',
    run: ({ extend }) => extend('next', 'cursorDownSelect'),
  },
  {
    keys: [KeyMod.Shift | KeyCode.LeftArrow],
    when: 'mxBlockStart',
    run: ({ extend }) => extend('previous', 'cursorLeftSelect'),
  },
  {
    keys: [KeyMod.Shift | KeyCode.RightArrow],
    when: 'mxBlockEnd',
    run: ({ extend }) => extend('next', 'cursorRightSelect'),
  },
  {
    keys: [KeyMod.Alt | KeyCode.UpArrow],
    when: 'mxBlockTop',
    run: ({ extend }) => extend('previous', 'editor.action.moveLinesUpAction'),
  },
  {
    keys: [KeyMod.Alt | KeyCode.DownArrow],
    when: 'mxBlockBottom',
    run: ({ extend }) => extend('next', 'editor.action.moveLinesDownAction'),
  },
  { keys: [KeyMod.CtrlCmd | KeyCode.Home], when: 'mxBlock', run: ({ goToEdge }) => goToEdge('first') },
  { keys: [KeyMod.CtrlCmd | KeyCode.End], when: 'mxBlock', run: ({ goToEdge }) => goToEdge('last') },
  { keys: [KeyCode.PageUp], when: 'mxBlock', run: ({ scrollPage }) => scrollPage(-1) },
  { keys: [KeyCode.PageDown], when: 'mxBlock', run: ({ scrollPage }) => scrollPage(1) },
  {
    keys: [KeyCode.Escape],
    when: 'mxBlock && !editorHasSelection && !editorHasMultipleSelections',
    run: ({ leave }) => leave(),
  },
];

/** `editor.addCommand` は取り消せないため、エディターごとに 1 度だけ呼ぶ。返す関数は、カーソルと範囲の位置関係を判定し直す。 */
export function installBlockKeys(editor: Editor, actions: BlockActions): () => void {
  const isBlock = editor.createContextKey<boolean>('mxBlock', false);
  const isTop = editor.createContextKey<boolean>('mxBlockTop', false);
  const isBottom = editor.createContextKey<boolean>('mxBlockBottom', false);
  const isStart = editor.createContextKey<boolean>('mxBlockStart', false);
  const isEnd = editor.createContextKey<boolean>('mxBlockEnd', false);

  for (const { keys, when, run } of KEYS) {
    for (const key of keys) {
      editor.addCommand(
        key,
        () => {
          run(actions);
        },
        `editorTextFocus && ${when}`,
      );
    }
  }

  const update = (): void => {
    const scope = currentEditScope();
    const model = editor.getModel();
    const position = editor.getPosition();
    const isEditing = scope.kind === 'block' && model !== null && position !== null;
    isBlock.set(isEditing);
    const isSingle = isEditing && editor.getSelections()?.length === 1;
    if (!isSingle) {
      for (const key of [isTop, isBottom, isStart, isEnd]) key.set(false);
      return;
    }

    const { lineNumber, column } = position;
    const lastColumn = model.getLineMaxColumn(scope.end);
    const top = editor.getTopForPosition(lineNumber, column);
    isStart.set(lineNumber === scope.start && column === 1);
    isEnd.set(lineNumber === scope.end && column === lastColumn);
    isTop.set(top === editor.getTopForPosition(scope.start, 1));
    isBottom.set(top === editor.getTopForPosition(scope.end, lastColumn));
  };

  editor.onDidChangeCursorSelection(update);
  editor.onDidChangeModelContent(update);
  editor.onDidContentSizeChange(update);
  return update;
}
