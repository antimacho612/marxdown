import { describe, expect, it } from 'vitest';

import { headOf } from './head';

const BODY = `## 見出し\n\n${'段落の文章。'.repeat(20)}\n\n`.repeat(1200);

describe('headOf', () => {
  it('短い文書では null を返す', () => {
    expect(headOf(BODY.slice(0, 50_000))).toBeNull();
  });

  it('長い文書では、見出しの手前で切った先頭を返す', () => {
    const head = headOf(BODY) ?? '';
    expect(head.length).toBeGreaterThanOrEqual(8000);
    expect(head.length).toBeLessThan(9000);
    expect(BODY.slice(head.length).startsWith('## ')).toBe(true);
  });

  it('見出しが無ければ、行の境界で切る', () => {
    const head = headOf('文章の行。\n'.repeat(30_000)) ?? '';
    expect(head.length).toBeLessThanOrEqual(64_001);
    expect(head.endsWith('。\n')).toBe(true);
  });

  it('改行が無ければ分けない', () => {
    expect(headOf('a'.repeat(200_000))).toBeNull();
  });

  it('Marp の文書は分けない', () => {
    expect(headOf(`---\nmarp: true\n---\n${BODY}`)).toBeNull();
    expect(headOf(`---\ntitle: x\n---\n${BODY}`)).not.toBeNull();
  });
});
