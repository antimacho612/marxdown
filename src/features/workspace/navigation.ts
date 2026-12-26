/** 読み込みとパースを待つ間に別の文書を開けるため、待った後に自分が最新かを確かめる。 */
import type { DocumentSession } from './document-session.svelte';

/** 読み込み中の文書と、表示が確定した文書を分けるのは、後から始めた読み込みが失敗しても、確定した文書の描画を続けるためである。 */
let loading: { session: DocumentSession } | null = null;
let committed: object = {};

/** 読み込みを始める。返す関数は、後から別の文書を開く処理が始まっていなければ `true` を返す。 */
export function beginOpen(session: DocumentSession): () => boolean {
  const own = { session };
  loading = own;
  return () => own === loading;
}

/**
 * 表示中の文書を差し替える時点で呼ぶ。読み込み中の処理はすべて無効になる。
 * 返す関数は、その後に別の文書へ差し替わっていなければ `true` を返す。
 */
export function commitOpen(): () => boolean {
  loading = null;
  const own = {};
  committed = own;
  return () => own === committed;
}

/** 返す関数は、呼んだ時点で表示していた文書が差し替わっていなければ `true` を返す。 */
export function whileShown(): () => boolean {
  const current = committed;
  return () => current === committed;
}

/** 読み込み中の処理を無効にする。表示中の文書の描画は続ける。 */
export function cancelPendingOpen(): void {
  loading = null;
}

/** 別のタブへの切り替えが、読み込みを待っているか。 */
export function isLeaving(session: DocumentSession): boolean {
  return loading !== null && loading.session !== session;
}
