// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { run } from '../../../../tests/editor-harness';
import { indentList, outdentList, stepOf } from './list';

describe('一段ぶんの幅 (stepOf)', () => {
  it('記法の幅を返す', () => {
    expect(stepOf('- a')).toBe(2);
    expect(stepOf('* a')).toBe(2);
    expect(stepOf('1. a')).toBe(3);
    expect(stepOf('10. a')).toBe(4);
    expect(stepOf('> a')).toBe(2);
  });

  it('タスクリストは箇条書きとして測る', () => {
    expect(stepOf('- [ ] a')).toBe(2);
    expect(stepOf('- [x] a')).toBe(2);
  });

  it('リストでも引用でもなければ null', () => {
    expect(stepOf('ただの段落')).toBeNull();
    expect(stepOf('# 見出し')).toBeNull();
  });
});

describe('Tab / Shift+Tab (F-EDIT-09)', () => {
  it('記法の幅ぶん下げる', () => {
    expect(run(indentList, '- a|')).toBe('  - a|');
    expect(run(indentList, '1. a|')).toBe('   1. a|');
  });

  it('タスクリストも 2 文字ぶん', () => {
    expect(run(indentList, '- [ ] a|')).toBe('  - [ ] a|');
  });

  it('戻す', () => {
    expect(run(outdentList, '  - a|')).toBe('- a|');
    expect(run(outdentList, '   1. a|')).toBe('1. a|');
  });

  it('これ以上戻せなければ何もしない', () => {
    expect(run(outdentList, '- a|')).toBeNull();
  });

  it('選択した行をまとめて動かす', () => {
    expect(run(indentList, '|- a\n- b|')).toBe('|  - a\n  - b|');
  });

  it('リスト行が 1 つも無ければ手を引く', () => {
    expect(run(indentList, 'ただの段落|')).toBeNull();
    expect(run(outdentList, '  ただの段落|')).toBeNull();
  });
});
