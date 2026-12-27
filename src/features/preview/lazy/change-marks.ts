import type { ChangeMarks } from '../changes';
import { diffBlocks, keyOf, type BlockRange } from './block-diff';

export interface Spot {
  /** 印の付いたブロックの番号。 */
  blocks: number[];
  /** 削除された場所。直後のブロックの番号で表す。 */
  removed: number[];
}

/**
 * 印を変更後のブロックの位置へ移し、`byOthers` なら変わったブロックに印を足す。
 * 変わったブロックに前から印があれば、自分の編集でも印を残す。
 */
export function advanceMarks(
  marks: ChangeMarks | null,
  before: readonly string[],
  after: readonly string[],
  byOthers: boolean,
): ChangeMarks | null {
  const ranges = diffBlocks(before, after);
  const changed = new Set<number>();
  const removed = new Set<number>();

  for (const block of marks?.changed ?? []) for (const at of moveBlock(block, ranges)) changed.add(at);
  for (const gap of marks?.removed ?? []) removed.add(moveGap(gap, ranges));

  if (byOthers) {
    for (const { oldStart, oldEnd, newStart, newEnd } of ranges) {
      const touched = [...before.slice(oldStart, oldEnd), ...after.slice(newStart, newEnd)];
      if (touched.every((block) => keyOf(block) === '')) continue;
      for (let at = newStart; at < newEnd; at++) changed.add(at);
      if (newStart === newEnd) removed.add(newStart);
    }
  }

  const count = spotsOf({ changed, removed }).length;
  return count === 0 ? null : { changed, removed, count };
}

/** 隣り合う印を 1 か所にまとめる。 */
export function spotsOf({ changed, removed }: Pick<ChangeMarks, 'changed' | 'removed'>): Spot[] {
  // ブロックと、その前後の隙間を 1 列に並べた位置で比べる。
  const positions = [...Array.from(changed, (at) => at * 2 + 1), ...Array.from(removed, (at) => at * 2)];
  const spots: Spot[] = [];
  let previous: number | null = null;

  for (const position of positions.toSorted((a, b) => a - b)) {
    const isBlock = position % 2 === 1;
    const distance = previous === null ? Infinity : position - previous;
    // 隙間どうしの距離が 2 のときは、間に変わっていないブロックがある。
    if (distance > 2 || (distance === 2 && !isBlock)) spots.push({ blocks: [], removed: [] });
    const spot = spots.at(-1)!;
    if (isBlock) spot.blocks.push((position - 1) / 2);
    else spot.removed.push(position / 2);
    previous = position;
  }
  return spots;
}

function moveBlock(block: number, ranges: readonly BlockRange[]): number[] {
  let shift = 0;
  for (const { oldStart, oldEnd, newStart, newEnd } of ranges) {
    if (block < oldStart) break;
    if (block < oldEnd) {
      if (oldEnd - oldStart === newEnd - newStart) return [block - oldStart + newStart];
      return Array.from({ length: newEnd - newStart }, (_, index) => newStart + index);
    }
    shift = newEnd - oldEnd;
  }
  return [block + shift];
}

function moveGap(gap: number, ranges: readonly BlockRange[]): number {
  let shift = 0;
  for (const { oldStart, oldEnd, newStart, newEnd } of ranges) {
    if (gap <= oldStart) break;
    if (gap < oldEnd) return newStart;
    shift = newEnd - oldEnd;
  }
  return gap + shift;
}
