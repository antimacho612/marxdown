/** 設定にしないと決めたオプションは `editor.ts` に置く（ADR-0012）。 */
import { formatFontFamily } from '@/features/settings';
import type { Ruler, Settings } from '@/platform';

import type { monaco } from './monaco';
import { readNumber, readValue } from './theme';

type EditorOptions = monaco.editor.IEditorOptions & monaco.editor.IGlobalEditorOptions;

/** Chromium の `scrollbar-width: thin` の太さ（px）に合わせる。 */
const SCROLLBAR_SIZE = 10;

export function editorOptions(values: Settings): EditorOptions {
  const wordWrap = values['editor.wordWrap'];

  return {
    fontFamily: fontFamily(values),
    fontSize: values['editor.fontSize'] * readNumber('--mx-zoom', 1),
    // 0 より大きく 8 未満の値は、倍率として扱われる。
    lineHeight: values['editor.lineHeight'],
    letterSpacing: values['editor.letterSpacing'],
    fontLigatures: values['editor.fontLigatures'],

    lineNumbers: values['editor.lineNumbers'],
    renderWhitespace: values['editor.renderWhitespace'],
    renderControlCharacters: values['editor.renderControlCharacters'],
    renderLineHighlight: values['editor.renderLineHighlight'],
    guides: { indentation: values['editor.guides.indentation'] },
    bracketPairColorization: { enabled: values['editor.bracketPairColorization.enabled'] },
    minimap: { enabled: values['editor.minimap.enabled'] },
    rulers: values['editor.rulers'].map(toMonacoRuler),
    padding: { top: values['editor.padding.top'] },

    wordWrap,
    wordWrapColumn: values['editor.wordWrapColumn'],
    wordWrapIndicator: values['editor.wordWrapIndicator'],
    wrappingIndent: values['editor.wrappingIndent'],
    tabSize: values['editor.tabSize'],
    insertSpaces: values['editor.insertSpaces'],
    wordSeparators: values['editor.wordSeparators'],
    wordSegmenterLocales: values['editor.wordSegmenterLocales'],
    cursorStyle: values['editor.cursorStyle'],
    cursorBlinking: values['editor.cursorBlinking'],
    cursorSurroundingLines: values['editor.cursorSurroundingLines'],
    scrollBeyondLastLine: values['editor.scrollBeyondLastLine'],

    // Monaco の既定は、登録していない DocumentSymbolProvider を毎回探す。
    stickyScroll: {
      enabled: values['editor.stickyScroll.enabled'],
      defaultModel: 'foldingProviderModel',
    },

    overviewRulerLanes: values['editor.find.showMatchesInScrollbar'] ? 1 : 0,

    folding: true,
    lineDecorationsWidth: 10,

    // NOTE: `updateOptions` は `scrollbar` をオブジェクトごと差し替えるため、`editor.ts` に分けると設定の変更時に既定値へ戻る。
    scrollbar: {
      horizontal: wordWrap === 'off' ? 'auto' : 'hidden',
      verticalScrollbarSize: SCROLLBAR_SIZE,
      horizontalScrollbarSize: SCROLLBAR_SIZE,
      useShadows: false,
    },
  };
}

/** 1 ブロックを編集するときのオプション。高さを行に合わせ、行の外の表示を無くす（ADR-0030）。 */
export function blockOptions(values: Settings): EditorOptions {
  const options = editorOptions(values);
  return {
    ...options,
    lineNumbers: 'off',
    renderLineHighlight: 'none',
    minimap: { enabled: false },
    stickyScroll: { enabled: false },
    overviewRulerLanes: 0,
    padding: { top: 0 },
    scrollBeyondLastLine: false,
    folding: false,
    lineDecorationsWidth: 0,
    scrollbar: { ...options.scrollbar, vertical: 'hidden', alwaysConsumeMouseWheel: false },
  };
}

/** NOTE: 指定したフォントに無い文字のために、既定のスタックを後ろに残す。 */
function fontFamily(values: Settings): string {
  const family = formatFontFamily(values['editor.fontFamily']);
  if (family === null) return readValue('--mx-font-code');
  return `${family}, ${readValue('--mx-font-code-stack')}`;
}

/** NOTE: `IRulerOption` の `color` は省略できず、テーマの色を使うときは `null` を渡す。 */
function toMonacoRuler(ruler: Ruler): number | monaco.editor.IRulerOption {
  return typeof ruler === 'number' ? ruler : { column: ruler.column, color: ruler.color ?? null };
}
