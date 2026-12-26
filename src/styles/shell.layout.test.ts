/** NOTE: jsdom は grid のレイアウトを計算しないため、CSS の宣言を調べる。 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

const SHELL = read('./shell.css');

const OVERLAYS = [
  ['通知バー', '../app/NoticeBar.svelte'],
  ['Welcome', '../features/workspace/Welcome.svelte'],
] as const;

describe('本文の面に重ねる要素の配置', () => {
  it('shell.css が置き場所を 1 か所で決めている', () => {
    expect(SHELL).toContain('.mx-over-main');
  });

  it('Split の grid には main という領域が無い（この前提が崩れたらこのテストごと見直す）', () => {
    const split = SHELL.slice(SHELL.indexOf("data-mx-mode='split'"));
    const areas = split.slice(split.indexOf('grid-template-areas'), split.indexOf('}'));

    expect(areas).not.toContain('main');
  });

  it.each(OVERLAYS)('%s が .mx-over-main を使い、grid-area を自分で持たない', (_name, path) => {
    const source = read(path);
    const declarations = source.replaceAll(/\/\*[\S\s]*?\*\//g, '');

    expect(source).toContain('mx-over-main');
    expect(declarations).not.toMatch(/grid-area:\s*main/);
  });
});
