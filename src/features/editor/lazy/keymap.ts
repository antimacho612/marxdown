/** NOTE: Monaco とアプリの両方に割り当たるキーは二重に処理されるため、`REMOVED` で Monaco から外す。 */
import { editorCommandKeys, runCommand } from '@/lib/commands';

import { runEdit, type MarkdownEdit } from './edits';
import { continueList, deleteMarkupBackward } from './enter';
import {
  insertLink,
  setHeading,
  toggleBlockquote,
  toggleBold,
  toggleBulletList,
  toggleCodeBlock,
  toggleInlineCode,
  toggleItalic,
  toggleOrderedList,
  toggleStrikethrough,
  toggleTaskCheck,
} from './format';
import { indentList, outdentList } from './list';
import { monaco } from './monaco';
import { moveToNextCell, moveToPreviousCell } from './table';

const { KeyCode, KeyMod } = monaco;

const KEYBOARD_SOURCE = 'keyboard';

const REMOVED: { keybinding: number; why: string }[] = [
  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyF, why: 'アプリの Ctrl+F が面ごとに振り分ける' },
  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyH, why: 'Ctrl+H も同じ経路を通す' },

  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyG, why: 'アプリの Ctrl+G が指定行へ移動を開く' },

  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyL, why: 'Ctrl+Shift+L は箇条書きの切替' },
  { keybinding: KeyMod.CtrlCmd | KeyCode.Enter, why: 'Ctrl+Enter はタスクリストのチェック切替' },
];

/** NOTE: `Ctrl+K` は Monaco では和音の先頭だが、`addCommand` の割り当てが優先されるためリンクの挿入になる。 */
const MARKDOWN: { keybinding: number; edit: MarkdownEdit }[] = [
  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyB, edit: toggleBold },
  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyI, edit: toggleItalic },
  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyX, edit: toggleStrikethrough },
  { keybinding: KeyMod.CtrlCmd | KeyCode.Backquote, edit: toggleInlineCode },
  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.Backquote, edit: toggleCodeBlock },
  { keybinding: KeyMod.CtrlCmd | KeyCode.KeyK, edit: insertLink },

  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.Period, edit: toggleBlockquote },
  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyL, edit: toggleBulletList },
  { keybinding: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyN, edit: toggleOrderedList },
  { keybinding: KeyMod.CtrlCmd | KeyCode.Enter, edit: toggleTaskCheck },

  ...[1, 2, 3, 4, 5, 6].map((level) => ({
    keybinding: KeyMod.CtrlCmd | KeyMod.Alt | (KeyCode.Digit0 + level),
    edit: setHeading(level),
  })),
  { keybinding: KeyMod.CtrlCmd | KeyMod.Alt | KeyCode.Digit0, edit: setHeading(0) },
];

/**
 * NOTE: Monaco のキーバインドは次の候補へ処理を渡せないため、処理しなかったときは既定の動作を `editor.trigger` で呼ぶ。
 * `source` は `'keyboard'` でなければならない。
 */
const FALLTHROUGH: {
  keybinding: number;
  /** NOTE: 選択範囲を動かすだけの操作は `runEdit` では「処理しなかった」と見なされるため、`edit` と分ける。 */
  move?: (editor: monaco.editor.ICodeEditor) => boolean;
  edit: MarkdownEdit;
  handler: string;
  payload?: unknown;
}[] = [
  { keybinding: KeyCode.Tab, move: moveToNextCell, edit: indentList, handler: 'tab' },
  { keybinding: KeyMod.Shift | KeyCode.Tab, move: moveToPreviousCell, edit: outdentList, handler: 'outdent' },
  { keybinding: KeyCode.Enter, edit: continueList, handler: 'type', payload: { text: '\n' } },
  { keybinding: KeyCode.Backspace, edit: deleteMarkupBackward, handler: 'deleteLeft' },
];

function commandFor(editor: monaco.editor.IStandaloneCodeEditor, edit: MarkdownEdit, source: string): () => void {
  return () => {
    runEdit(editor, edit, source);
  };
}

/** 英字のキーだけに対応する。 */
function toKeybinding(shortcut: string): number {
  const parts = shortcut.split('+');
  let keybinding: number = KeyCode[`Key${parts.at(-1) ?? ''}` as 'KeyA'];
  if (parts.includes('Ctrl')) keybinding |= KeyMod.CtrlCmd;
  if (parts.includes('Shift')) keybinding |= KeyMod.Shift;
  if (parts.includes('Alt')) keybinding |= KeyMod.Alt;
  return keybinding;
}

/** NOTE: 指定しないと、検索ボックスでの `Backspace` や `Tab` が本文に適用される。 */
const EDITOR_TEXT_FOCUS = 'editorTextFocus';

export function installEditorKeymap(editor: monaco.editor.IStandaloneCodeEditor): void {
  monaco.editor.addKeybindingRules(REMOVED.map(({ keybinding }) => ({ keybinding, command: null })));

  for (const { keybinding, edit } of MARKDOWN) {
    editor.addCommand(keybinding, commandFor(editor, edit, 'markdown.format'), EDITOR_TEXT_FOCUS);
  }

  for (const { id, key } of editorCommandKeys()) {
    editor.addCommand(
      toKeybinding(key),
      () => {
        runCommand(id);
      },
      EDITOR_TEXT_FOCUS,
    );
  }

  for (const { keybinding, move, edit, handler, payload } of FALLTHROUGH) {
    editor.addCommand(
      keybinding,
      () => {
        if (move?.(editor) === true) return;
        if (runEdit(editor, edit, 'markdown.list')) return;
        editor.trigger(KEYBOARD_SOURCE, handler, payload ?? null);
      },
      EDITOR_TEXT_FOCUS,
    );
  }
}
