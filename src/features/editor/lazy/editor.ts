/**
 * NOTE: Preview へ切り替えても、Undo 履歴を保つため破棄しない。
 * Monaco は EOL を推定するため、LF を明示して読み書きしないと CRLF が混ざる（N-CMP-03）。
 */
import { settingsStore } from '@/features/settings';
import { scrollSync } from '@/features/view';
import { attachEditor, getDocumentText, liveRender, shown } from '@/features/workspace';

import type { EditScope } from '../scope';
import { installCursorReport } from './cursor';
import { runEdit } from './edits';
import { installHeadingFolding } from './folding';
import { installEditorKeymap } from './keymap';
import { MARKDOWN_LANGUAGE_ID, monaco } from './monaco';
import { editorOptions } from './options';
import { editorPalette } from './palette';
import { installPaste } from './paste';
import { createScrollPort } from './scroll-port';
import { EditSurface } from './surface';
import { formatTable } from './table';
import { applyEditorTheme, watchEditorTokens } from './theme';
import { watchEditorSettings } from './watch-settings.svelte';

let editor: monaco.editor.IStandaloneCodeEditor | null = null;
let surface: EditSurface | null = null;

/** NOTE: タブごとにモデルを分けないと、切り替えた先の Undo で前の文書の本文が編集面へ入る。 */
interface TabModel {
  model: monaco.editor.ITextModel;
  documentId: string;
  /**
   * `getAlternativeVersionId()` は Undo で同じ版に戻ると同じ値を返す。
   * ディスクと一致する版がモデルに無ければ `null`。
   */
  cleanVersionId: number | null;
  viewState: monaco.editor.ICodeEditorViewState | null;
  subscription: monaco.IDisposable;
}

const tabModels = new Map<number, TabModel>();

let currentKey: number | null = null;

function currentModel(): monaco.editor.ITextModel | null {
  return editor?.getModel() ?? null;
}

function readText(): string {
  return currentModel()?.getValue(monaco.editor.EndOfLinePreference.LF) ?? '';
}

function currentEntry(): TabModel | null {
  if (currentKey === null) return null;
  return tabModels.get(currentKey) ?? null;
}

function createTabModel(documentId: string, text: string): TabModel {
  const model = monaco.editor.createModel(text, MARKDOWN_LANGUAGE_ID);
  model.setEOL(monaco.editor.EndOfLineSequence.LF);

  const entry: TabModel = {
    model,
    documentId,
    cleanVersionId: model.getAlternativeVersionId(),
    viewState: null,
    subscription: model.onDidChangeContent(() => {
      // NOTE: `editor.onDidChangeModelContent` は Undo で版が戻る前に発火するため、モデル側を購読する。
      // 表示していないモデルの変更は無視する。
      if (model !== currentModel()) return;
      shown.session.textDirty = model.getAlternativeVersionId() !== entry.cleanVersionId;
      liveRender.schedule();
    }),
  };
  return entry;
}

function disposeEntry(entry: TabModel): void {
  entry.subscription.dispose();
  entry.model.dispose();
}

/** NOTE: `attachEditor` は本文の保持分を破棄するため、その前に読む。 */
export function mountEditor(host: HTMLElement): monaco.editor.IStandaloneCodeEditor {
  if (editor) return editor;

  const doc = getDocumentText();

  editor = monaco.editor.create(host, {
    model: null,
    automaticLayout: true,

    ...editorOptions(settingsStore.values),

    overviewRulerBorder: false,
    hideCursorInOverviewRuler: true,
    smoothScrolling: false,

    // NOTE: 編集箇所以外を自動で書き換える機能のため、設定項目にしない（N-CMP-03）。
    detectIndentation: false,
    trimAutoWhitespace: false,
    formatOnPaste: false,
    formatOnType: false,
    autoIndent: 'keep',

    copyWithSyntaxHighlighting: false,

    quickSuggestions: false,
    suggestOnTriggerCharacters: false,
    wordBasedSuggestions: 'off',
    // `occurrencesHighlight` は言語サービスを必要とするため無効にする。
    occurrencesHighlight: 'off',
    selectionHighlight: true,
    unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false },
  });

  const mounted = new EditSurface(editor, host);
  surface = mounted;
  const refreshAppearance = (): void => {
    // NOTE: `applyEditorTheme` は適用済みのトークンを読み出すため、配色を先に適用する。
    editorPalette.apply();
    applyEditorTheme();
    mounted.applyOptions();
  };

  refreshAppearance();

  void editorPalette.install(refreshAppearance);
  watchEditorTokens(refreshAppearance);
  watchEditorSettings(refreshAppearance);

  installEditorKeymap(editor);
  // NOTE: `editor.getDomNode()` はこの時点で `null` を返す。
  installPaste(editor, host);
  installCursorReport(editor);
  installHeadingFolding(editor);

  scrollSync.attachEditor(createScrollPort(editor));

  attachEditor({
    read: () => (currentModel() ? readText() : doc),
    replace: (text) => {
      const current = currentModel();
      if (!current) return;
      surface?.release();
      current.pushEditOperations(null, [{ range: current.getFullModelRange(), text }], () => null);
    },
    replaceLine: (line, text) => {
      const current = currentModel();
      if (!current) return;
      // Monaco の行番号は 1 始まり、`data-line` は 0 始まりである。
      const number = line + 1;
      if (number < 1 || number > current.getLineCount()) return;
      current.pushEditOperations(
        null,
        [
          {
            range: current
              .getFullModelRange()
              .setStartPosition(number, 1)
              .setEndPosition(number, current.getLineMaxColumn(number)),
            text,
          },
        ],
        () => null,
      );
    },
    sync: () => {
      const entry = currentEntry();
      if (entry) entry.cleanVersionId = entry.model.getAlternativeVersionId();
    },
    revision: () => currentModel()?.getAlternativeVersionId() ?? -1,
    rebase: ({ key, documentId }, revision) => {
      const entry = tabModels.get(key);
      if (entry?.documentId === documentId) entry.cleanVersionId = revision;
    },
    markUnsaved: markCurrentUnsaved,
    switchTo: switchToDocument,
    dispose: disposeTabModel,
    relabel: (key, documentId) => {
      const entry = tabModels.get(key);
      if (entry) entry.documentId = documentId;
    },
  });
  // プレビューでチェックボックスを切り替えた後など、マウントした時点で既に未保存のことがある。
  if (shown.session.textDirty) markCurrentUnsaved();

  return editor;
}

/** いまの版がダーティ判定の基準になっていれば、基準を無くす。 */
function markCurrentUnsaved(): void {
  const entry = currentEntry();
  if (entry && entry.cleanVersionId === entry.model.getAlternativeVersionId()) entry.cleanVersionId = null;
}

function switchToDocument(key: number, documentId: string, text: string): void {
  const target = editor;
  if (!target) return;

  surface?.release();
  const leaving = currentEntry();
  if (leaving) leaving.viewState = target.saveViewState();

  const existing = tabModels.get(key);
  let entry = existing;

  if (existing && existing.documentId !== documentId) {
    disposeEntry(existing);
    entry = undefined;
  }

  if (entry === undefined) {
    entry = createTabModel(documentId, text);
    tabModels.set(key, entry);
  }

  currentKey = key;
  target.setModel(entry.model);

  if (entry === existing && entry.model.getValue(monaco.editor.EndOfLinePreference.LF) !== text) {
    entry.model.pushEditOperations(null, [{ range: entry.model.getFullModelRange(), text }], () => null);
  }

  if (entry.viewState) target.restoreViewState(entry.viewState);
}

/** NOTE: エディターから外さずに破棄すると、Monaco が破棄済みのモデルを描画し続けようとする。 */
function disposeTabModel(key: number): void {
  const entry = tabModels.get(key);
  if (!entry) return;

  if (currentKey === key) {
    surface?.release();
    editor?.setModel(null);
    currentKey = null;
  }
  disposeEntry(entry);
  tabModels.delete(key);
}

export function mountedEditor(): monaco.editor.IStandaloneCodeEditor | null {
  return editor;
}

export function isEditorMounted(): boolean {
  return editor !== null;
}

export function focusEditor(): void {
  editor?.focus();
}

/** 適用した範囲を返す。マウントしていなければ何もしない。 */
export function setEditScope(scope: EditScope): EditScope {
  return surface?.show(scope) ?? { kind: 'none' };
}

export function currentEditScope(): EditScope {
  return surface?.scope ?? { kind: 'none' };
}

export function onHistoryOutsideScope(listener: (lines: { start: number; end: number }) => void): () => void {
  return surface?.onHistoryOutside(listener) ?? (() => {});
}

export function openEditorSearch(replace: boolean): void {
  if (!editor) return;
  const id = replace ? 'editor.action.startFindReplaceAction' : 'actions.find';
  void editor.getAction(id)?.run();
}

export function gotoLine(): void {
  if (!editor) return;
  editor.focus();
  void editor.getAction('editor.action.gotoLine')?.run();
}

export function formatTableAtCursor(): void {
  // WYSIWYG でどのブロックも編集していなければ、対象になるカーソルが画面に無い。
  if (!editor || currentEditScope().kind === 'none') return;
  editor.focus();
  runEdit(editor, formatTable, 'markdown.table');
}

/** NOTE: 閉じる処理はアクションではなくコマンドとして登録されているため、`getAction` では取得できない。 */
export function closeEditorSearch(): void {
  editor?.trigger('marxdown.find', 'closeFindWidget', null);
}

/** NOTE: 合成した `KeyboardEvent` は `keyCode` が 0 で Monaco のキー解決を通らないため、`type` を直接呼ぶ。 */
export function typeForBench(text: string): void {
  editor?.trigger('keyboard', 'type', { text });
}

export function moveToEndForBench(): void {
  const current = currentModel();
  if (!editor || !current) return;
  const lineNumber = current.getLineCount();
  editor.setPosition({ lineNumber, column: current.getLineMaxColumn(lineNumber) });
  editor.revealLine(lineNumber);
}

export function setSplitSync(on: boolean): void {
  if (on) scrollSync.start();
  else scrollSync.stop();
}
