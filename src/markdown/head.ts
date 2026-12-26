const HEAD_MIN = 8000;
const HEAD_MAX = 64_000;

/** これより短い文書は、全体をパースしても表示の遅れを感じない。 */
const LONG_DOCUMENT = 100_000;

/**
 * 長い文書の、先に描画する先頭部分を返す。短い文書では `null` を返す。
 * NOTE: ブロックの途中で切れることがあるため、全体をパースした後に描画し直す前提で使う。
 */
export function headOf(text: string): string | null {
  // Marp は、先頭だけをスライドに変換しても無駄になる。
  if (text.length < LONG_DOCUMENT || /^\u{FEFF}?---\n[^]*?^marp[ \t]*:/mu.test(text.slice(0, HEAD_MIN))) return null;

  const heading = text.indexOf('\n#', HEAD_MIN);
  const end = heading === -1 || heading > HEAD_MAX ? text.lastIndexOf('\n', HEAD_MAX) : heading;
  return end <= 0 ? null : text.slice(0, end + 1);
}
