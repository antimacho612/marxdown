import { describe, expect, it } from 'vitest';

import { renderBlocks } from '@/markdown/pipeline';

import { diffBlocks, keyOf, type BlockRange } from './block-diff';

function blocksOf(source: string): string[] {
  return renderBlocks(source).blocks;
}

function diff(before: string, after: string): BlockRange[] {
  return diffBlocks(blocksOf(before), blocksOf(after));
}

function range(oldStart: number, oldEnd: number, newStart: number, newEnd: number): BlockRange {
  return { oldStart, oldEnd, newStart, newEnd };
}

describe('変わった範囲の特定', () => {
  it('変わっていなければ、範囲を返さない', () => {
    expect(diff('# a\n\nb\n', '# a\n\nb\n')).toEqual([]);
  });

  it('追加・変更・削除を、それぞれ 1 つの範囲で返す', () => {
    expect(diff('a\n\nc', 'a\n\nb\n\nc')).toEqual([range(1, 1, 1, 2)]);
    expect(diff('a\n\nb\n\nc', 'a\n\nB\n\nc')).toEqual([range(1, 2, 1, 2)]);
    expect(diff('a\n\nb\n\nc', 'a\n\nc')).toEqual([range(1, 2, 1, 1)]);
  });

  it('離れた 2 か所が変わったら、間を含めずに 2 つの範囲を返す', () => {
    expect(diff('a\n\nb\n\nc\n\nd\n\ne', 'a\n\nB\n\nc\n\nd\n\nE')).toEqual([range(1, 2, 1, 2), range(4, 5, 4, 5)]);
  });

  it('隣り合う変更は 1 つの範囲にまとめる', () => {
    expect(diff('a\n\nb\n\nc\n\nd', 'a\n\nB\n\nC\n\nd')).toEqual([range(1, 3, 1, 3)]);
  });

  it('行がずれただけのブロックは、入れ子の行番号も含めて同じとみなす', () => {
    const rest = '- x\n  - y\n- z\n\n> q\n>\n> r\n\n```js\nlet a;\n```\n';
    expect(diff(rest, `new\n\n${rest}`)).toEqual([range(0, 0, 0, 1)]);
  });

  it('同じ見出しが増えて id の連番がずれただけの見出しは、同じとみなす', () => {
    expect(diff('intro\n\n## Setup\n\nx', '## Setup\n\nintro\n\n## Setup\n\nx')).toEqual([range(0, 0, 0, 1)]);
  });

  it('同じ内容のブロックが並ぶ文書でも、増えたブロックだけを返す', () => {
    expect(diff('a\n\n---\n\n---\n\n---', 'a\n\n---\n\n---\n\nnew\n\n---')).toEqual([range(3, 3, 3, 4)]);
    expect(diff('a\n\n---\n\nb\n\n---\n\nc', 'A\n\n---\n\nb\n\n---\n\nC')).toEqual([
      range(0, 1, 0, 1),
      range(4, 5, 4, 5),
    ]);
  });

  it('片方が空なら、全体を 1 つの範囲で返す', () => {
    expect(diffBlocks([], blocksOf('a\n\nb'))).toEqual([range(0, 0, 0, 2)]);
    expect(diffBlocks(blocksOf('a\n\nb'), [])).toEqual([range(0, 2, 0, 0)]);
    expect(diffBlocks([], [])).toEqual([]);
  });

  it('返した範囲を変更前に当てはめると、変更後と一致する', () => {
    let seed = 1;
    const random = (below: number): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const paragraphs = (): string[] =>
      Array.from({ length: random(12) }, () => ['---', 'a', 'b', '- c', '## d'][random(5)]!);

    for (let round = 0; round < 300; round++) {
      const before = blocksOf(paragraphs().join('\n\n'));
      const after = blocksOf(paragraphs().join('\n\n'));
      const applied: string[] = [];
      let at = 0;
      for (const { oldStart, oldEnd, newStart, newEnd } of diffBlocks(before, after)) {
        applied.push(...before.slice(at, oldStart), ...after.slice(newStart, newEnd));
        at = oldEnd;
      }
      applied.push(...before.slice(at));
      expect(applied.map(keyOf)).toEqual(after.map(keyOf));
    }
  });
});
