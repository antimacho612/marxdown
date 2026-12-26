import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bench, describe } from 'vitest';

import { render, renderBlocks } from '@/markdown/pipeline';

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
      'renderBlocks (分割)',
      () => {
        renderBlocks(text);
      },
      options,
    );
  });
}
