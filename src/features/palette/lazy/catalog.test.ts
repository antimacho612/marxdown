// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { COMMAND_CATALOG, type CommandEntry } from './catalog';
import { fuzzyFilter } from './fuzzy';

const NOT_LISTED: Record<string, string> = {
  'document.openPath': '対象を引数で取る。実行するのは最近開いたファイルの 1 件ごと',
  'tab.select': '対象（何番目か）を引数で取る。実行するのは Ctrl+1〜9',
};

describe('コマンドカタログ', () => {
  it('すべてのコマンドが載っている', async () => {
    const { COMMAND_IDS } = await import('@/app/commands');

    const inCatalog = new Set(COMMAND_CATALOG.map((entry) => entry.id));
    const missing = COMMAND_IDS.filter((id) => !inCatalog.has(id) && !(id in NOT_LISTED));

    expect(missing).toEqual([]);
  });

  it('存在しないコマンドを載せていない', async () => {
    const { COMMAND_IDS } = await import('@/app/commands');
    const known = new Set<string>(COMMAND_IDS);

    expect(COMMAND_CATALOG.filter((entry) => !known.has(entry.id))).toEqual([]);
  });

  it('同じコマンドを二重に載せていない', () => {
    const ids = COMMAND_CATALOG.map((entry) => entry.id);
    expect(ids).toHaveLength(new Set(ids).size);
  });
});

describe('英語キーワード', () => {
  it('すべてのコマンドが持っている', () => {
    expect(COMMAND_CATALOG.filter((entry) => entry.keywords.trim() === '')).toEqual([]);
  });

  it('半角小文字と空白だけでできている', () => {
    const malformed = COMMAND_CATALOG.filter((entry) => !/^[a-z]+( [a-z]+)*$/.test(entry.keywords));
    expect(malformed.map((entry) => entry.id)).toEqual([]);
  });

  it('同じ語を重ねていない', () => {
    const duplicated = COMMAND_CATALOG.filter((entry) => {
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
    expect(fuzzyFilter(COMMAND_CATALOG, 'ふぁいる', keysOf)[0]?.id).toBe('document.open');
  });

  it('英語でファイル操作のコマンドが並ぶ', () => {
    const ids = fuzzyFilter(COMMAND_CATALOG, 'file', keysOf).map((entry) => entry.id);

    expect(ids).toContain('document.open');
    expect(ids).toContain('document.save');
    expect(ids).not.toContain('preview.zoomIn');
  });

  it('英語で当たるのは語を書いたコマンドだけである', () => {
    expect(fuzzyFilter(COMMAND_CATALOG, 'zoom', keysOf).map((entry) => entry.id)).toEqual([
      'preview.zoomIn',
      'preview.zoomOut',
      'preview.zoomReset',
    ]);
  });
});
