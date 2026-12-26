// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { fuzzyFilter } from '@/features/palette/lazy/fuzzy';

import { COMMAND_CATALOG, type CommandEntry } from './catalog';

const ENTRIES = Object.entries(COMMAND_CATALOG).map(([id, entry]) => ({ id, ...entry }));

describe('英語キーワード', () => {
  it('すべてのコマンドが持っている', () => {
    expect(ENTRIES.filter((entry) => entry.keywords.trim() === '')).toEqual([]);
  });

  it('半角小文字と空白だけでできている', () => {
    const malformed = ENTRIES.filter((entry) => !/^[a-z]+( [a-z]+)*$/.test(entry.keywords));
    expect(malformed.map((entry) => entry.id)).toEqual([]);
  });

  it('同じ語を重ねていない', () => {
    const duplicated = ENTRIES.filter((entry) => {
      const words = entry.keywords.split(' ');
      return words.length !== new Set(words).size;
    });
    expect(duplicated.map((entry) => entry.id)).toEqual([]);
  });
});

describe('パレットからの引き方', () => {
  const keysOf = (entry: CommandEntry): string[] => [
    typeof entry.label === 'function' ? entry.label() : entry.label,
    entry.keywords,
  ];

  it('ひらがなでカタカナのラベルに当たる', () => {
    expect(fuzzyFilter(ENTRIES, 'ふぁいる', keysOf)[0]?.id).toBe('document.open');
  });

  it('英語でファイル操作のコマンドが並ぶ', () => {
    const ids = fuzzyFilter(ENTRIES, 'file', keysOf).map((entry) => entry.id);

    expect(ids).toContain('document.open');
    expect(ids).toContain('document.save');
    expect(ids).not.toContain('preview.zoomIn');
  });

  it('英語で当たるのは語を書いたコマンドだけである', () => {
    expect(fuzzyFilter(ENTRIES, 'zoom', keysOf).map((entry) => entry.id)).toEqual([
      'preview.zoomIn',
      'preview.zoomOut',
      'preview.zoomReset',
    ]);
  });
});
