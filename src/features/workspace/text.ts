/**
 * NOTE: 本文を `$state` に置かない（ADR-0005）。
 * エディターのマウント後は Monaco のモデルが本文を持ち、こちらの保持分は破棄する。
 */
import { documentIdOf, emptySession, type DocumentSession, type UnsavedState } from './document-session.svelte';
import { shown } from './shown.svelte';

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

let port: EditorTextPort | null = null;

/** 表示中の文書の本文を差し替える。 */
export function setDocumentText(text: string): void {
  port?.replace(text);
  shown.session.text = port ? null : text;
}

/** 表示する文書を切り替える。`session.meta` を先に設定しておく。 */
export function showDocument(session: DocumentSession, text: string): void {
  session.documentId = documentIdOf(session.meta);
  shown.session = session;
  port?.switchTo(session.id, session.documentId, text);
  session.text = port ? null : text;
}

export interface DocumentIdentity {
  key: number;
  documentId: string;
}

export function relabelDocument(session: DocumentSession, path: string): void {
  session.documentId = path;
  port?.relabel(session.id, path);
}

export interface TextSnapshot {
  session: DocumentSession;
  documentId: string;
  content: string;
  revision: number | null;
}

export function captureText(): TextSnapshot {
  const { session } = shown;
  return {
    session,
    documentId: session.documentId,
    content: getDocumentText(),
    revision: port?.revision() ?? null,
  };
}

/** タブが閉じられるか、同じタブで別の文書が開かれると `false` になる。 */
export function isStillOpen({ session, documentId }: TextSnapshot): boolean {
  return !session.closed && session.documentId === documentId;
}

export function isStillShown(snapshot: TextSnapshot): boolean {
  return shown.session === snapshot.session && isStillOpen(snapshot);
}

/** 途中でエディターがマウントされると版を比べられないため、その場合は本文を比べる。 */
export function isTextUnchanged(snapshot: TextSnapshot): boolean {
  const revision = port?.revision() ?? null;
  if (revision !== null && snapshot.revision !== null) return revision === snapshot.revision;
  return getDocumentText() === snapshot.content;
}

export function rebaseDocumentText(snapshot: TextSnapshot): void {
  const { session, documentId, revision } = snapshot;
  if (revision !== null) port?.rebase({ key: session.id, documentId }, revision);
}

/** 本文を差し替えた直後に呼ぶ。 */
export function restoreUnsaved(session: DocumentSession, { textDirty, eolOverride }: UnsavedState): void {
  session.eolOverride = eolOverride;
  session.textDirty = textDirty;
  if (textDirty) port?.markUnsaved();
  else port?.sync();
}

export function disposeDocument(session: DocumentSession): void {
  port?.dispose(session.id);
  session.closed = true;
}

/** NOTE: エディター経由では `onDidChangeContent` でダーティになるため、マウントされていないときだけここで設定する。 */
export function replaceDocumentLine(line: number, text: string): boolean {
  if (port) {
    port.replaceLine(line, text);
    return true;
  }

  const { session } = shown;
  const lines = (session.text ?? '').split('\n');
  if (lines[line] === undefined) return false;
  lines[line] = text;
  session.text = lines.join('\n');
  return true;
}

export function getDocumentText(): string {
  if (port) return port.read();
  return shown.session.text ?? '';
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

  // 閉じたタブのモデルを作り直すと、破棄する機会が無い。
  const session = shown.session.closed ? emptySession() : shown.session;
  next.switchTo(session.id, session.documentId, shown.session.text ?? '');
  shown.session.text = null;
}

export function detachEditor(): void {
  if (!port) return;
  shown.session.text = port.read();
  port = null;
}
