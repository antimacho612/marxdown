/** キーリピートの更新は、最後の値だけを次のフレームで反映する（ADR-0005）。 */
import { documentStore } from '@/features/document';

import type { monaco } from './monaco';

let pending: monaco.IPosition | null = null;
let frame: number | null = null;

export function installCursorReport(editor: monaco.editor.IStandaloneCodeEditor): void {
  publish(editor.getPosition());

  editor.onDidChangeCursorPosition((e) => {
    schedule(e.position);
  });
}

export function stopCursorReport(): void {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  pending = null;
  documentStore.cursor = null;
}

function schedule(position: monaco.IPosition): void {
  pending = position;
  if (frame !== null) return;

  frame = requestAnimationFrame(() => {
    frame = null;
    publish(pending);
    pending = null;
  });
}

function publish(position: monaco.IPosition | null): void {
  if (!position) return;
  const current = documentStore.cursor;
  if (current && current.line === position.lineNumber && current.column === position.column) return;
  documentStore.cursor = { line: position.lineNumber, column: position.column };
}
