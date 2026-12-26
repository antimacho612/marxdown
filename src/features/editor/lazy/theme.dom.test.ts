// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { MARKDOWN_LANGUAGE_ID, monaco } from './monaco';
import { applyEditorTheme } from './theme';

/** 色が同じトークンには、同じ `mtk` クラスが割り当てられる。 */
async function colorClassOf(source: string, text: string): Promise<string | undefined> {
  const host = document.createElement('div');
  host.innerHTML = await monaco.editor.colorize(source, MARKDOWN_LANGUAGE_ID, {});
  return [...host.querySelectorAll('span[class^="mtk"]')].find((span) => span.textContent === text)?.className;
}

beforeEach(() => {
  document.body.innerHTML = '<div id="mx-editor"></div>';
  applyEditorTheme();
});

describe('コードブロックの文字色', () => {
  it.each([
    ['言語の指定なし', '```\nbody\n```'],
    ['言語の指定あり', '```ts\nbody\n```'],
    ['波線', '~~~\nbody\n~~~'],
    ['波線で言語の指定あり', '~~~ts\nbody\n~~~'],
  ])('%s の中身は本文と同じ色になる', async (_name, source) => {
    const plain = await colorClassOf('body', 'body');
    expect(plain).toBeDefined();
    expect(await colorClassOf(source, 'body')).toBe(plain);
  });
});
