/** 読み直しで変わった場所の印。ブロックは `ParseResult.blocks` の番号で表す。 */
export interface ChangeMarks {
  changed: ReadonlySet<number>;
  /** 削除された場所。直後のブロックの番号で表し、末尾ではブロックの数と同じになる。 */
  removed: ReadonlySet<number>;
  /** 隣り合う印を 1 か所と数えた数。 */
  count: number;
}
