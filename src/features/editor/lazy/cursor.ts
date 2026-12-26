/** キーリピートの更新は、最後の値だけを次のフレームで反映する（ADR-0005）。 */
import { shown } from '@/features/workspace';

import type { monaco } from './monaco';

/** 返す関数は報告を止め、位置を消す。 */
export function installCursorReport(editor: monaco.editor.IStandaloneCodeEditor): () => void {
  let pending: monaco.IPosition | null = null;
  let frame: number | null = null;

  publish(editor.getPosition());

  const subscription = editor.onDidChangeCursorPosition(({ position }) => {
    pending = position;
    frame ??= requestAnimationFrame(() => {
      frame = null;
      publish(pending);
    });
  });

  return () => {
    subscription.dispose();
    if (frame !== null) cancelAnimationFrame(frame);
    shown.cursor = null;
  };
}

function publish(position: monaco.IPosition | null): void {
  if (!position) return;
  const current = shown.cursor;
  if (current && current.line === position.lineNumber && current.column === position.column) return;
  shown.cursor = { line: position.lineNumber, column: position.column };
}
