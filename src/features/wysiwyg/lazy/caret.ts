/** 対応する文字がこれより離れていれば、記法の中の別の文字と見なして飛ばす。 */
const MAX_SKIP = 200;

/** 描画した文字に現れない記法。同じ長さの空白に置き換え、文字の対応を取るときに飛ばす。 */
const UNRENDERED = [
  /!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])?/g,
  /(?<=\])\([^)]*\)/g,
  /(?<=\])\[[^\]]*\]/g,
  /<\/?[a-z][^>]*>/gi,
  /^[\t >]*(?:`{3,}|~{3,}).*$/gm,
];

/**
 * 描画した文字の位置を、Markdown の中の位置に対応付ける。
 * 記法を解釈せず文字を順に照合するため、同じ文字が続く箇所では前後にずれることがある。
 * @param offset `rendered` の中の位置
 */
export function sourceOffset(source: string, rendered: string, offset: number): number {
  let visible = source;
  for (const pattern of UNRENDERED) visible = visible.replaceAll(pattern, (matched) => ' '.repeat(matched.length));

  // 空白は記法の側と対応しないため、空白の直後では次の文字の手前に置く。
  const startsWord = /(?:^|\s)$/.test(rendered.slice(0, offset)) && /\S/.test(rendered.slice(offset));
  const before = rendered.slice(0, offset).replaceAll(/\s/g, '');
  const next = rendered.slice(offset).trimStart().slice(0, 1);
  let at = 0;
  let matched = false;
  for (const char of (startsWord ? before + next : before).split('')) {
    const found = visible.indexOf(char, at);
    matched = found !== -1 && found - at <= MAX_SKIP;
    if (matched) at = found + 1;
  }
  return startsWord && matched ? at - 1 : at;
}
