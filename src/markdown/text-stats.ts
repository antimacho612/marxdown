const CJK = /[぀-ゟ゠-ヿ㐀-䶿一-鿿豈-﫿　-〿＀-￯]/;

const LATIN_WORD = /[A-Za-z0-9][A-Za-z0-9'’-]*/g;

const CJK_PER_MINUTE = 450;
const LATIN_WORDS_PER_MINUTE = 220;

export interface TextStats {
  chars: number;
  words: number;
  readingMinutes: number;
}

export function measure(text: string): TextStats {
  let cjk = 0;
  let chars = 0;

  for (const ch of text) {
    if (/\s/.test(ch)) continue;
    chars++;
    if (CJK.test(ch)) cjk++;
  }

  const words = text.match(LATIN_WORD)?.length ?? 0;

  const minutes = cjk / CJK_PER_MINUTE + words / LATIN_WORDS_PER_MINUTE;
  const readingMinutes = chars === 0 ? 0 : Math.max(1, Math.round(minutes));

  return { chars, words, readingMinutes };
}
