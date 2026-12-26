/**
 * NOTE: 本文を `$state` に置かない（ADR-0005）。
 * エディターのマウント後は Monaco のモデルが本文を持ち、こちらの保持分は破棄する。
 */

export interface EditorTextPort {
  read: () => string;
  replace: (text: string) => void;
  sync: () => void;
  switchTo: (key: number, documentId: string, text: string) => void;
  /** @param line 0 始まりの行番号。 */
  replaceLine: (line: number, text: string) => void;
  dispose: (key: number) => void;
  /** 付け替えないと、次の `switchTo` で別の文書と見なされ、Undo 履歴が失われる。 */
  relabel: (key: number, documentId: string) => void;
}

let held: string | null = null;

let port: EditorTextPort | null = null;

let current: DocumentIdentity | null = null;

/** タブ id は 1 から始まるため衝突しない。 */
const NO_DOCUMENT: DocumentIdentity = { key: 0, documentId: '<none>' };

export function setDocumentText(text: string, document: DocumentIdentity | null = null): void {
  if (document !== null) current = document;

  if (port) {
    if (document === null) port.replace(text);
    else port.switchTo(document.key, document.documentId, text);
    held = null;
    return;
  }
  held = text;
}

export interface DocumentIdentity {
  key: number;
  documentId: string;
}

export function relabelDocumentText(key: number, documentId: string): void {
  if (current?.key === key) current = { key, documentId };
  port?.relabel(key, documentId);
}

export function disposeDocumentText(key: number): void {
  port?.dispose(key);
}

/** NOTE: エディター経由では `onDidChangeContent` でダーティになるため、マウントされていないときだけここで設定する。 */
export function replaceDocumentLine(line: number, text: string): boolean {
  if (port) {
    port.replaceLine(line, text);
    return true;
  }

  const lines = (held ?? '').split('\n');
  if (lines[line] === undefined) return false;
  lines[line] = text;
  held = lines.join('\n');
  return true;
}

export function getDocumentText(): string {
  if (port) return port.read();
  return held ?? '';
}

export function syncDocumentText(): void {
  port?.sync();
}

/**
 * NOTE: 本文を読み取ってから呼ぶ。
 * 逆にすると空の本文でマウントされる。
 */
export function attachEditor(next: EditorTextPort): void {
  port = next;

  const identity = current ?? NO_DOCUMENT;
  next.switchTo(identity.key, identity.documentId, held ?? '');
  held = null;
}

export function detachEditor(): void {
  if (!port) return;
  held = port.read();
  port = null;
}

export function resetDocumentText(): void {
  held = null;
  port = null;
  current = null;
}
