import { describe, expect, it } from 'vitest';

import { internals } from './scroll-sync';

const { lineForTop, topForLine } = internals;

const ANCHORS = [
  { line: 1, top: 0 },
  { line: 3, top: 40 },
  { line: 23, top: 400 },
];

describe('行 → 位置', () => {
  it('アンカーそのものの行は、その位置になる', () => {
    expect(topForLine(ANCHORS, 3)).toBe(40);
    expect(topForLine(ANCHORS, 23)).toBe(400);
  });

  it('アンカーのあいだは線形に補間する', () => {
    expect(topForLine(ANCHORS, 13)).toBe(220);
  });

  it('先頭より前は先頭に貼り付く', () => {
    expect(topForLine(ANCHORS, 1)).toBe(0);
    expect(topForLine(ANCHORS, 0)).toBe(0);
  });

  it('末尾より後ろは末尾に貼り付く', () => {
    expect(topForLine(ANCHORS, 999)).toBe(400);
  });

  it('アンカーが無ければ null', () => {
    expect(topForLine([], 5)).toBeNull();
  });
});

describe('位置 → 行', () => {
  it('アンカーそのものの位置は、その行になる', () => {
    expect(lineForTop(ANCHORS, 40)).toBe(3);
    expect(lineForTop(ANCHORS, 400)).toBe(23);
  });

  it('アンカーのあいだは線形に補間する', () => {
    expect(lineForTop(ANCHORS, 220)).toBe(13);
  });

  it('端は貼り付く', () => {
    expect(lineForTop(ANCHORS, -50)).toBe(1);
    expect(lineForTop(ANCHORS, 9999)).toBe(23);
  });

  it('アンカーが無ければ null', () => {
    expect(lineForTop([], 100)).toBeNull();
  });

  it('高さ 0 の区間があっても壊れない', () => {
    const flat = [
      { line: 1, top: 0 },
      { line: 5, top: 0 },
      { line: 9, top: 100 },
    ];

    expect(lineForTop(flat, 0)).toBe(1);
    expect(Number.isNaN(lineForTop(flat, 50) ?? Number.NaN)).toBe(false);
  });

  it('行が同じ区間があっても壊れない', () => {
    const same = [
      { line: 4, top: 0 },
      { line: 4, top: 80 },
      { line: 9, top: 200 },
    ];

    expect(Number.isNaN(topForLine(same, 4) ?? Number.NaN)).toBe(false);
  });
});

describe('往復', () => {
  it('行 → 位置 → 行 で戻る', () => {
    for (const line of [1, 3, 8, 13, 23]) {
      const top = topForLine(ANCHORS, line);
      expect(top).not.toBeNull();
      expect(lineForTop(ANCHORS, top ?? 0)).toBeCloseTo(line, 6);
    }
  });
});
