import type { OutlineItem } from '@/markdown/plugins/line-map';

/** 行番号は 1 始まりである。 */
export interface HeadingRange {
  start: number;
  end: number;
}

/** @param isBlank 1 始まりの行番号を受け取り、空行かを返す。 */
export function headingRanges(
  items: readonly Pick<OutlineItem, 'level' | 'line'>[],
  lineCount: number,
  isBlank: (line: number) => boolean,
): HeadingRange[] {
  // 次の見出しの 0 始まりの行番号は、1 始まりで数えた直前の行と同じ値になる。
  const ends = Array.from({ length: items.length }, () => lineCount);
  const open: number[] = [];
  for (const [index, item] of items.entries()) {
    while (open.length > 0) {
      const top = open.at(-1) ?? 0;
      if ((items[top]?.level ?? 0) < item.level) break;
      ends[top] = item.line;
      open.pop();
    }
    open.push(index);
  }

  const ranges: HeadingRange[] = [];
  for (const [index, item] of items.entries()) {
    const start = item.line + 1;
    let end = Math.min(ends[index] ?? lineCount, lineCount);
    while (end > start && isBlank(end)) end--;
    if (end > start) ranges.push({ start, end });
  }
  return ranges;
}
