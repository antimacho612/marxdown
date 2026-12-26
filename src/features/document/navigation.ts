/**
 * 読み込みとパースを待つ間に別の文書を開けるため、待った後に自分が最新かを番号で確かめる。
 * 番号を 2 つに分けるのは、後から始めた読み込みが失敗しても、表示が確定した文書の描画を続けるためである。
 */
let requested = 0;
let committed = 0;

/** 読み込みを始める。返す関数は、後から別の文書を開く処理が始まっていなければ `true` を返す。 */
export function beginOpen(): () => boolean {
  const own = ++requested;
  return () => own === requested;
}

/**
 * 表示中の文書を差し替える時点で呼ぶ。読み込み中の処理はすべて無効になる。
 * 返す関数は、その後に別の文書へ差し替わっていなければ `true` を返す。
 */
export function commitOpen(): () => boolean {
  requested++;
  const own = ++committed;
  return () => own === committed;
}

/** 読み込み中の処理を無効にする。表示中の文書の描画は続ける。 */
export function cancelPendingOpen(): void {
  requested++;
}
