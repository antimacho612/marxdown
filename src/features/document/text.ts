/**
 * NOTE: 本文を `$state` に置かない（ADR-0005）。
 * エディターのマウント後は Monaco のモデルが本文を持ち、こちらの保持分は破棄する。
 */

export interface EditorTextPort {
  read: () => string;
  replace: (text: string) => void;
  sync: () => void;
  /** 表示中の本文の版。編集で変わり、Undo で戻ると同じ値に戻る。 */
  revision: () => number;
  /**
   * 指定した版をダーティ判定の基準にする（保存を待つ間に編集が進んだとき）。
   * `documentId` が一致しなければ何もしない。
   */
  rebase: (document: DocumentIdentity, revision: number) => void;
  /** 表示中の本文がどの版でもディスクと一致しないことを伝える。既に別の版が基準になっていれば、その基準を残す。 */
  markUnsaved: () => void;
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

/** 表示中の文書のタブが閉じられ、次の文書へ移る前の状態。この間は本文を読めない。 */
const CLOSED_DOCUMENT: DocumentIdentity = { key: -1, documentId: '<closed>' };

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

export function shownDocument(): DocumentIdentity | null {
  return current;
}

export function isShownDocumentClosed(): boolean {
  return current === CLOSED_DOCUMENT;
}

export interface TextSnapshot {
  document: DocumentIdentity | null;
  content: string;
  revision: number | null;
}

export function captureText(): TextSnapshot {
  return { document: current, content: getDocumentText(), revision: port?.revision() ?? null };
}

export function isStillShown(snapshot: TextSnapshot): boolean {
  return current?.key === snapshot.document?.key && current?.documentId === snapshot.document?.documentId;
}

/** 途中でエディターがマウントされると版を比べられないため、その場合は本文を比べる。 */
export function isTextUnchanged(snapshot: TextSnapshot): boolean {
  const revision = port?.revision() ?? null;
  if (revision !== null && snapshot.revision !== null) return revision === snapshot.revision;
  return getDocumentText() === snapshot.content;
}

export function rebaseDocumentText(snapshot: TextSnapshot): void {
  if (snapshot.document !== null && snapshot.revision !== null) port?.rebase(snapshot.document, snapshot.revision);
}

export function markDocumentTextUnsaved(): void {
  port?.markUnsaved();
}

export function disposeDocumentText(key: number): void {
  port?.dispose(key);
  if (current?.key === key) current = CLOSED_DOCUMENT;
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
