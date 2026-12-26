/** NOTE: `lib/` へ移すと、共有チャンクに入りクリティカルパスの予算に含まれる（`vite.config.ts`）。 */

const NORMALIZED = /[\u{30A1}-\u{30F6}\u{FF01}-\u{FF5E}]/gu;

/** NOTE: 位置で加点するため、1 文字対 1 文字の変換だけを行う。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(NORMALIZED, (char) => {
    const code = char.charCodeAt(0);
    return String.fromCharCode(code - (code >= 0xff01 ? 0xfee0 : 0x60));
  });
}

export function fuzzyScore(text: string, query: string): number | null {
  if (query === '') return 0;

  const haystack = normalize(text);
  let cursor = 0;
  let previous = -2;
  let score = 0;

  for (const ch of normalize(query)) {
    if (ch === ' ') continue;
    const at = haystack.indexOf(ch, cursor);
    if (at < 0) return null;

    score += at === previous + 1 ? 8 : Math.max(1, 4 - (at - previous - 1));
    previous = at;
    cursor = at + 1;
  }

  score += Math.max(0, 6 - cursor + 1);
  score -= text.length * 0.01;
  return score;
}

export function fuzzyFilter<T>(items: readonly T[], query: string, keysOf: (item: T) => readonly string[]): T[] {
  const matches: { item: T; index: number; rank: number; score: number }[] = [];
  for (const [index, item] of items.entries()) {
    for (const [rank, key] of keysOf(item).entries()) {
      const score = fuzzyScore(key, query);
      if (score === null) continue;
      matches.push({ item, index, rank, score });
      break;
    }
  }
  const ordered =
    query === '' ? matches : matches.toSorted((a, b) => a.rank - b.rank || b.score - a.score || a.index - b.index);
  return ordered.map((match) => match.item);
}
