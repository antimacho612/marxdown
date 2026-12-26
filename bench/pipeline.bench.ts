import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bench, describe } from 'vitest';

import { render, renderChunks } from '@/markdown/pipeline';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

function load(name: string): string | null {
  const path = join(FIXTURES, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

const cases = [
  ['tiny.md', '2KB — LLM の短い回答'],
  ['readme.md', '12KB — 最頻ケース'],
  ['spec.md', '120KB — 長い設計書'],
  ['huge.md', '2MB — 巨大ドキュメント'],
  ['extreme.md', '10MB — 単調なログ'],
] as const;

for (const [name, label] of cases) {
  const text = load(name);
  if (text === null) continue;

  const heavy = text.length > 4 * 1024 * 1024;
  const options = heavy ? { iterations: 3, warmupIterations: 1, time: 0 } : {};

  describe(`${name} (${label})`, () => {
    bench(
      'render (一括)',
      () => {
        render(text);
      },
      options,
    );

    bench(
      'renderChunks (段階的)',
      () => {
        renderChunks(text, 40, 200);
      },
      options,
    );
  });
}

describe('段階的描画の最初のチャンクだけ', () => {
  const text = load('huge.md');
  if (text === null) return;

  // NOTE: パースは全体に対して行われるため、測れるのは分割のオーバーヘッドであって最初の画面までの時間ではない。
  bench('先頭 40 ブロックで分割', () => {
    renderChunks(text, 40, 200);
  });
});
