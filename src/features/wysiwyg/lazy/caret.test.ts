import { describe, expect, it } from 'vitest';

import { sourceOffset } from './caret';

/** `|` の位置を渡し、対応する位置に `|` を入れて返す。 */
function map(source: string, marked: string): string {
  const offset = marked.indexOf('|');
  const at = sourceOffset(source, marked.replace('|', ''), offset);
  return `${source.slice(0, at)}|${source.slice(at)}`;
}

describe('描画した文字の位置から、Markdown の位置を求める', () => {
  it.each([
    ['ただの文章', 'ただ|の文章', 'ただ|の文章'],
    ['## 見出し', '|見出し', '## |見出し'],
    ['## 見出し', '見出し|', '## 見出し|'],
    ['前の **太字** の後', '前の 太|字 の後', '前の **太|字** の後'],
    ['前の **太字** の後', '前の 太字 の|後', '前の **太字** の|後'],
    ['[bar](https://example.com/baz) baz', 'bar ba|z', '[bar](https://example.com/baz) ba|z'],
    ['![b](b.png) abc', ' ab|c', '![b](b.png) ab|c'],
    ['a <b>b</b> br', 'a b b|r', 'a <b>b</b> b|r'],
    ['一行目\n二行目', '一行目\n二|行目', '一行目\n二|行目'],
    ['一行目\n二行目', '一行目\n|二行目', '一行目\n|二行目'],
    ['a **b**', 'a |b', 'a **|b**'],
    ['```js\njson\n```', 'js|on\n', '```js\njs|on\n```'],
    ['- 一つ目\n- 二つ目', '\n一つ目\n二つ|目\n', '- 一つ目\n- 二つ|目'],
  ])('%j を描画した %j は %j になる', (source, rendered, expected) => {
    expect(map(source, rendered)).toBe(expected);
  });

  it('対応する文字が無ければ、先頭を返す', () => {
    expect(sourceOffset('$$\n\\alpha\n$$', 'α', 1)).toBe(0);
    expect(sourceOffset('', '', 0)).toBe(0);
  });
});
