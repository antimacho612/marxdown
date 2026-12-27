import { withoutLines } from '../blocks';

/** 変更前の `[oldStart, oldEnd)` が、変更後の `[newStart, newEnd)` に置き換わったことを表す。 */
export interface BlockRange {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
}

/** 同じ内容が繰り返される範囲で総当たりの比較を行う上限。超える範囲は、まとめて 1 つの変更とみなす。 */
const MAX_TABLE_CELLS = 1_000_000;

/** 行番号と、位置によって変わる見出しの `id` の連番は比べない。 */
export function diffBlocks(before: readonly string[], after: readonly string[]): BlockRange[] {
  const isSame = (i: number, j: number): boolean =>
    before[i] === after[j] || keyOf(before[i] ?? '') === keyOf(after[j] ?? '');

  let head = 0;
  const shorter = Math.min(before.length, after.length);
  while (head < shorter && isSame(head, head)) head++;
  let tail = 0;
  while (tail < shorter - head && isSame(before.length - 1 - tail, after.length - 1 - tail)) tail++;

  const ids = new Map<string, number>();
  const toId = (block: string): number => {
    const key = keyOf(block);
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    return id;
  };
  const differ = new Differ(
    before.slice(head, before.length - tail).map(toId),
    after.slice(head, after.length - tail).map(toId),
  );
  return differ.run().map((range) => ({
    oldStart: range.oldStart + head,
    oldEnd: range.oldEnd + head,
    newStart: range.newStart + head,
    newEnd: range.newEnd + head,
  }));
}

export function keyOf(block: string): string {
  return withoutLines(block)
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .replaceAll(/(<h[1-6][^>]*?) id="[^"]*"/g, '$1')
    .trim();
}

interface Pair {
  old: number;
  new: number;
}

/** 両方に 1 度だけ現れるブロックで区切り、区切れない範囲だけを総当たりで比べる。 */
class Differ {
  readonly #before: readonly number[];
  readonly #after: readonly number[];
  readonly #ranges: BlockRange[] = [];

  constructor(before: readonly number[], after: readonly number[]) {
    this.#before = before;
    this.#after = after;
  }

  run(): BlockRange[] {
    this.#compare({ oldStart: 0, oldEnd: this.#before.length, newStart: 0, newEnd: this.#after.length });
    return this.#ranges;
  }

  #compare({ oldStart, oldEnd, newStart, newEnd }: BlockRange): void {
    while (oldStart < oldEnd && newStart < newEnd && this.#before[oldStart] === this.#after[newStart]) {
      oldStart++;
      newStart++;
    }
    while (oldStart < oldEnd && newStart < newEnd && this.#before[oldEnd - 1] === this.#after[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }
    const range = { oldStart, oldEnd, newStart, newEnd };
    if (oldStart === oldEnd || newStart === newEnd) {
      this.#add(range);
      return;
    }

    const unique = this.#uniquePairs(range);
    if (unique.length > 0) {
      this.#split(range, unique, (gap) => this.#compare(gap));
      return;
    }
    const isSmall = (oldEnd - oldStart) * (newEnd - newStart) <= MAX_TABLE_CELLS;
    this.#split(range, isSmall ? this.#commonPairs(range) : [], (gap) => this.#add(gap));
  }

  #split(range: BlockRange, pairs: readonly Pair[], visit: (gap: BlockRange) => void): void {
    let { oldStart, newStart } = range;
    for (const pair of pairs) {
      visit({ oldStart, oldEnd: pair.old, newStart, newEnd: pair.new });
      oldStart = pair.old + 1;
      newStart = pair.new + 1;
    }
    visit({ oldStart, oldEnd: range.oldEnd, newStart, newEnd: range.newEnd });
  }

  #add(range: BlockRange): void {
    if (range.oldStart === range.oldEnd && range.newStart === range.newEnd) return;
    this.#ranges.push(range);
  }

  #uniquePairs({ oldStart, oldEnd, newStart, newEnd }: BlockRange): Pair[] {
    const olds = uniquePositions(this.#before, oldStart, oldEnd);
    const news = uniquePositions(this.#after, newStart, newEnd);
    const pairs: Pair[] = [];
    for (const [id, old] of olds) {
      const at = news.get(id);
      if (old !== null && at !== undefined && at !== null) pairs.push({ old, new: at });
    }
    return longestIncreasing(pairs.toSorted((a, b) => a.old - b.old));
  }

  /** 最長共通部分列を求める。 */
  #commonPairs({ oldStart, oldEnd, newStart, newEnd }: BlockRange): Pair[] {
    const width = newEnd - newStart + 1;
    const lengths = new Uint32Array((oldEnd - oldStart + 1) * width);
    const at = (old: number, next: number): number => (old - oldStart) * width + (next - newStart);

    for (let old = oldEnd - 1; old >= oldStart; old--) {
      for (let next = newEnd - 1; next >= newStart; next--) {
        lengths[at(old, next)] =
          this.#before[old] === this.#after[next]
            ? lengths[at(old + 1, next + 1)]! + 1
            : Math.max(lengths[at(old + 1, next)]!, lengths[at(old, next + 1)]!);
      }
    }

    const pairs: Pair[] = [];
    let old = oldStart;
    let next = newStart;
    while (old < oldEnd && next < newEnd) {
      if (this.#before[old] === this.#after[next]) pairs.push({ old: old++, new: next++ });
      else if (lengths[at(old + 1, next)]! >= lengths[at(old, next + 1)]!) old++;
      else next++;
    }
    return pairs;
  }
}

/** 2 度以上現れる値は `null` にする。 */
function uniquePositions(ids: readonly number[], start: number, end: number): Map<number, number | null> {
  const positions = new Map<number, number | null>();
  for (let i = start; i < end; i++) {
    const id = ids[i]!;
    positions.set(id, positions.has(id) ? null : i);
  }
  return positions;
}

/** `old` の昇順に並んだ組から、`new` も昇順になる最長の並びを選ぶ。 */
function longestIncreasing(pairs: readonly Pair[]): Pair[] {
  const tails: number[] = [];
  const previous: number[] = [];
  for (const [index, pair] of pairs.entries()) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[tails[middle]!]!.new < pair.new) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? tails[low - 1]! : -1;
    tails[low] = index;
  }

  const chosen: Pair[] = [];
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index]!) chosen.push(pairs[index]!);
  return chosen.toReversed();
}
