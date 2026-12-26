import type { EditorScrollPort } from '@/features/view';

import type { monaco } from './monaco';

type Editor = monaco.editor.IStandaloneCodeEditor;

function clampLine(editor: Editor, line: number): number {
  const lines = editor.getModel()?.getLineCount() ?? 1;
  return Math.min(lines, Math.max(1, line));
}

function lineAtOffset(editor: Editor, offset: number): number {
  let low = 1;
  let high = editor.getModel()?.getLineCount() ?? 1;

  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2);
    if (editor.getTopForLineNumber(middle) <= offset) low = middle;
    else high = middle - 1;
  }

  return low;
}

export function createScrollPort(editor: Editor): EditorScrollPort {
  return {
    topLine() {
      const offset = editor.getScrollTop();
      const line = lineAtOffset(editor, offset);
      const top = editor.getTopForLineNumber(line);
      // 折り返した行は複数行ぶんの高さを持つ。
      const height = editor.getBottomForLineNumber(line) - top;
      const fraction = height > 0 ? Math.min(1, Math.max(0, (offset - top) / height)) : 0;
      return line + fraction;
    },

    scrollToLine(line) {
      const whole = clampLine(editor, Math.floor(line));
      const top = editor.getTopForLineNumber(whole);
      const height = editor.getBottomForLineNumber(whole) - top;
      editor.setScrollTop(top + height * (line - Math.floor(line)));
    },

    revealLine(line, options = {}) {
      const target = clampLine(editor, line);
      editor.setPosition({ lineNumber: target, column: 1 });
      editor.revealLineInCenterIfOutsideViewport(target);
      if (options.focus !== false) editor.focus();
    },

    onScroll(listener) {
      const subscription = editor.onDidScrollChange((event) => {
        if (event.scrollTopChanged) listener();
      });
      return () => {
        subscription.dispose();
      };
    },
  };
}
