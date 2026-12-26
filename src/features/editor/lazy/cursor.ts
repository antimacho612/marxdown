/** キーリピートの更新は、最後の値だけを次のフレームで反映する（ADR-0005）。 */
import { shown } from '@/features/workspace';

import type { monaco } from './monaco';

export function installCursorReport(editor: monaco.editor.IStandaloneCodeEditor): void {
  let frame: number | null = null;

  publish(editor.getPosition());

  // NOTE: モデルの切り替えでは `onDidChangeCursorPosition` が発火しない。
  editor.onDidChangeModel(() => publish(editor.getPosition()));

  editor.onDidChangeCursorPosition(() => {
    frame ??= requestAnimationFrame(() => {
      frame = null;
      publish(editor.getPosition());
    });
  });
}

function publish(position: monaco.IPosition | null): void {
  if (!position) return;
  const current = shown.cursor;
  if (current && current.line === position.lineNumber && current.column === position.column) return;
  shown.cursor = { line: position.lineNumber, column: position.column };
}
