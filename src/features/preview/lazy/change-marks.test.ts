import { describe, expect, it } from 'vitest';

import type { ChangeMarks } from '../changes';
import { advanceMarks } from './change-marks';

interface Shown {
  changed: number[];
  removed: number[];
  count: number;
}

function show(marks: ChangeMarks | null): Shown | null {
  return marks && { changed: [...marks.changed], removed: [...marks.removed], count: marks.count };
}

function byOthers(marks: ChangeMarks | null, before: string, after: string): ChangeMarks | null {
  return advanceMarks(marks, [...before], [...after], true);
}

function byMe(marks: ChangeMarks | null, before: string, after: string): ChangeMarks | null {
  return advanceMarks(marks, [...before], [...after], false);
}

describe('印の引き継ぎ', () => {
  it('外部で変わったブロックに印を付け、前からある印は新しい位置へ移す', () => {
    const first = byOthers(null, 'abcd', 'abCd');
    expect(show(first)).toEqual({ changed: [2], removed: [], count: 1 });

    expect(show(byOthers(first, 'abCd', 'xabCd'))).toEqual({ changed: [3, 0], removed: [], count: 2 });
  });

  it('外部で消えたブロックは、消えた場所に印を残す', () => {
    const removed = byOthers(null, 'abc', 'ac');
    expect(show(removed)).toEqual({ changed: [], removed: [1], count: 1 });
    expect(show(byOthers(removed, 'ac', 'xac'))).toEqual({ changed: [0], removed: [2], count: 2 });
    expect(show(byOthers(null, 'abc', 'ab'))).toEqual({ changed: [], removed: [2], count: 1 });
  });

  it('自分が編集したブロックには印を付けず、前からある印は残す', () => {
    const marks = byOthers(null, 'abcd', 'abCd');
    expect(show(byMe(marks, 'abCd', 'xAbCd'))).toEqual({ changed: [3], removed: [], count: 1 });
    expect(show(byMe(marks, 'abCd', 'abZd'))).toEqual({ changed: [2], removed: [], count: 1 });
    expect(show(byMe(marks, 'abCd', 'abYZd'))).toEqual({ changed: [2, 3], removed: [], count: 1 });
    expect(byMe(null, 'abc', 'xyz')).toBeNull();
  });

  it('印の付いたブロックを自分で消すと、その印も消える', () => {
    expect(byMe(byOthers(null, 'abcd', 'abCd'), 'abCd', 'abd')).toBeNull();
  });

  it('隣り合う印は 1 か所と数える', () => {
    expect(byOthers(null, 'abcde', 'aBCde')?.count).toBe(1);
    expect(byOthers(null, 'abcde', 'aBcDe')?.count).toBe(2);
    // 変わったブロックのすぐ後ろが、続けて削除された。
    expect(byOthers(byOthers(null, 'abcde', 'aBcde'), 'aBcde', 'aBde')?.count).toBe(1);
    // 削除された 2 か所の間に、変わっていないブロックがある。
    expect(byOthers(null, 'abcde', 'ace')?.count).toBe(2);
  });

  it('表示されない HTML コメントだけの変更には印を付けない', () => {
    expect(advanceMarks(null, ['<p>a</p>\n'], ['<!-- x -->\n', '<p>a</p>\n'], true)).toBeNull();
    expect(advanceMarks(null, ['<p>a</p>\n<!-- x -->\n'], ['<p>a</p>\n<!-- y -->\n'], true)).toBeNull();
  });
});
