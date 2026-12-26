/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { render, renderChunks } from '@/markdown/pipeline';
import { DEFAULT_CHUNK_BLOCKS, DEFAULT_FIRST_CHUNK_BLOCKS } from '@/markdown/protocol';
import { measure } from '@/markdown/text-stats';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'bench', 'fixtures');

const NAMES = ['tiny.md', 'readme.md', 'spec.md', 'diagram.md', 'math.md', 'huge.md', 'extreme.md'] as const;

function load(name: string): string | null {
  const path = join(FIXTURES, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

const available = NAMES.filter((name) => existsSync(join(FIXTURES, name)));

describe.skipIf(available.length === 0)('基準ファイルセット', () => {
  it('すべて生成されている（`pnpm fixtures`）', () => {
    expect(available).toEqual([...NAMES]);
  });

  for (const name of NAMES) {
    describe(name, () => {
      const text = load(name);

      it.skipIf(text === null)('段階的描画の経路で落ちない', { timeout: 120_000 }, () => {
        const result = renderChunks(text!, DEFAULT_FIRST_CHUNK_BLOCKS, DEFAULT_CHUNK_BLOCKS);

        expect(result.chunks.length).toBeGreaterThan(0);
        expect(result.chunks[0]).not.toBe('');
      });

      it.skipIf(text === null)('一括描画の経路でも落ちない', { timeout: 120_000 }, () => {
        expect(render(text!).html).not.toBe('');
      });

      it.skipIf(text === null)('文字数を数えられる', { timeout: 120_000 }, () => {
        const stats = measure(text!);
        expect(stats.chars).toBeGreaterThan(0);
        expect(stats.readingMinutes).toBeGreaterThan(0);
      });
    });
  }

  it('2MB は段階的に描ける（N-PERF-04）', () => {
    const text = load('huge.md');
    if (text === null) return;

    const result = renderChunks(text, DEFAULT_FIRST_CHUNK_BLOCKS, DEFAULT_CHUNK_BLOCKS);

    expect(result.chunks.length).toBeGreaterThan(1);
  }, 180_000);

  /** NOTE: `extreme.md` は全体が 1 つのコードフェンスのため、分割すると HTML が壊れる。 */
  it('10MB の単一コードフェンスは割れない。それでも落ちない', () => {
    const text = load('extreme.md');
    if (text === null) return;

    expect(statSync(join(FIXTURES, 'extreme.md')).size).toBeGreaterThan(9_000_000);

    const result = renderChunks(text, DEFAULT_FIRST_CHUNK_BLOCKS, DEFAULT_CHUNK_BLOCKS);

    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]).toContain('<code');
  }, 180_000);
});
