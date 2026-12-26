// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { run, runAt } from '../../../../tests/editor-harness';
import { continuationOf, continueList, deleteMarkupBackward } from './enter';

describe('継続の組み立て (continuationOf)', () => {
  it('箇条書き・引用はそのまま続ける', () => {
    expect(continuationOf('- a')?.prefix).toBe('- ');
    expect(continuationOf('  * a')?.prefix).toBe('  * ');
    expect(continuationOf('> a')?.prefix).toBe('> ');
  });

  it('番号付きリストは 1 つ進める', () => {
    expect(continuationOf('1. a')?.prefix).toBe('2. ');
    expect(continuationOf('  9) a')?.prefix).toBe('  10) ');
  });

  it('タスクリストは未チェックで続ける', () => {
    expect(continuationOf('- [x] a')?.prefix).toBe('- [ ] ');
    expect(continuationOf('- [ ] a')?.prefix).toBe('- [ ] ');
  });

  it('リストでも引用でもなければ null', () => {
    expect(continuationOf('ただの段落')).toBeNull();
    expect(continuationOf('# 見出し')).toBeNull();
  });
});

describe('Enter で続ける (F-EDIT-09, 10)', () => {
  it('記法を引き継いで次の行を作る', () => {
    expect(run(continueList, '- a|')).toBe('- a\n- |');
    expect(run(continueList, '> a|')).toBe('> a\n> |');
  });

  it('番号は 1 つ進む', () => {
    expect(run(continueList, '1. a|')).toBe('1. a\n2. |');
  });

  it('続きの項目の番号は触らない (N-CMP-03)', () => {
    expect(run(continueList, '1. a|\n2. b')).toBe('1. a\n2. |\n2. b');
  });

  it('入れ子の深さを保つ', () => {
    expect(run(continueList, '  - a|')).toBe('  - a\n  - |');
  });

  it('行の途中で押すと、後ろが次の項目になる', () => {
    expect(run(continueList, '- ab|cd')).toBe('- ab\n- |cd');
  });

  it('空の項目で押すとリストを抜ける', () => {
    expect(run(continueList, '- |')).toBe('|');
    expect(run(continueList, '  1. |')).toBe('|');
  });

  it('選択範囲は置き換わる', () => {
    expect(run(continueList, '- a|bc|d')).toBe('- a\n- |d');
  });

  it.each(['|- a', '|1. a', '|- [ ] a', '|> a', '  |- a', '|  - a', '-| a', '|- ', '|- a|'])(
    '記法の途中や手前なら手を引く: %s',
    (source) => {
      expect(run(continueList, source)).toBeNull();
    },
  );

  it('複数カーソルでは、記法の手前のカーソルだけ通常の改行になる', () => {
    const atEndAndLineStart = [[3], [4]];
    expect(runAt(continueList, '- a\n- b', atEndAndLineStart)).toBe('- a\n- |\n\n|- b');
    expect(runAt(continueList, '- a\n  - b', atEndAndLineStart)).toBe('- a\n- |\n\n|  - b');
  });

  it('リストでなければ手を引く', () => {
    expect(run(continueList, 'ただの段落|')).toBeNull();
    expect(run(continueList, '# 見出し|')).toBeNull();
  });
});

describe('Backspace で記法を畳む', () => {
  it('記法のちょうど後ろなら、記法をまとめて消す', () => {
    expect(run(deleteMarkupBackward, '- |a')).toBe('|a');
    expect(run(deleteMarkupBackward, '1. |a')).toBe('|a');
    expect(run(deleteMarkupBackward, '- [ ] |a')).toBe('|a');
  });

  it('入れ子ならインデントを残す', () => {
    expect(run(deleteMarkupBackward, '  - |a')).toBe('  |a');
  });

  it('記法の後ろでなければ手を引く', () => {
    expect(run(deleteMarkupBackward, '- a|')).toBeNull();
    expect(run(deleteMarkupBackward, 'ただの段落|')).toBeNull();
  });

  it('選択があるときは手を引く', () => {
    expect(run(deleteMarkupBackward, '- |a|')).toBeNull();
  });
});
