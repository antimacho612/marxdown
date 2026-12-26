import { bench, describe } from 'vitest';

import { fuzzyFilter } from '@/features/palette/lazy/fuzzy';

function makePaths(count: number): { name: string }[] {
  const words = ['architecture', 'roadmap', 'design', 'notes', 'index', 'spec', 'memory', 'startup', 'tabs', 'panes'];
  return Array.from({ length: count }, (_, i) => ({
    name: `${words[i % words.length]}-${String(i).padStart(4, '0')}.md`,
  }));
}

const textOf = (item: { name: string }): string => item.name;

const cases = [
  [1000, '1000 件 — 判定に使う規模'],
  [5000, '5000 件 — 上限（`dir.rs` の MAX_FILES）'],
] as const;

for (const [count, label] of cases) {
  const items = makePaths(count);

  describe(label, () => {
    bench('1 文字（"a"）', () => {
      fuzzyFilter(items, 'a', textOf);
    });

    bench('7 文字（"roadmap"）', () => {
      fuzzyFilter(items, 'roadmap', textOf);
    });

    bench('一致なし（"zzzzzz"）', () => {
      fuzzyFilter(items, 'zzzzzz', textOf);
    });
  });
}
