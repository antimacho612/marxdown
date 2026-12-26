// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { frontMatterCodeHtml } from '@/markdown/plugins/front-matter';

import { BlockView, CHUNK_BLOCKS, FIRST_CHUNK_BLOCKS } from './blocks';

let el: HTMLElement;
let view: BlockView;

beforeEach(() => {
  document.body.replaceChildren();
  vi.stubGlobal('requestIdleCallback', undefined);
  el = document.createElement('div');
  document.body.append(el);
  view = new BlockView(el);
});

function painted(blocks: string[], frontMatter: string | null = null): void {
  void view.replace(blocks, frontMatter);
}

function tops(): Element[] {
  return [...(el.querySelector('.mx-content')?.children ?? [])];
}

describe('patch', () => {
  it('変わっていないブロックの要素はそのまま残す', () => {
    painted(['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n', '<p data-line="4">c</p>\n']);
    const [a, b, c] = tops();
    b?.setAttribute('data-mx-enhanced', '');

    const result = view.patch(
      ['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n', '<p data-line="4">C</p>\n'],
      null,
    );

    expect(result).toBe('patched');
    const [a2, b2, c2] = tops();
    expect(a2).toBe(a);
    expect(b2).toBe(b);
    expect(b2?.hasAttribute('data-mx-enhanced')).toBe(true);
    expect(c2).not.toBe(c);
    expect(c2?.textContent).toBe('C');
  });

  it('行番号だけが変わったブロックは data-line だけを書き換える', () => {
    painted(['<p data-line="0">a</p>\n', '<ul data-line="2">\n<li data-line="2">x</li>\n</ul>\n']);
    const [, list] = tops();

    view.patch(['<p data-line="0">a\nb</p>\n', '<ul data-line="3">\n<li data-line="3">x</li>\n</ul>\n'], null);

    const [, list2] = tops();
    expect(list2).toBe(list);
    expect(list2?.getAttribute('data-line')).toBe('3');
    expect(list2?.querySelector('li')?.getAttribute('data-line')).toBe('3');
  });

  it('ブロックが増えても前後の要素は残し、正しい位置に入れる', () => {
    painted(['<p data-line="0">a</p>\n', '<p data-line="2">c</p>\n']);
    const [a, c] = tops();

    view.patch(['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n', '<p data-line="4">c</p>\n'], null);

    const after = tops();
    expect(after.map((e) => e.textContent)).toEqual(['a', 'b', 'c']);
    expect(after[0]).toBe(a);
    expect(after[2]).toBe(c);
    expect(after[2]?.getAttribute('data-line')).toBe('4');
  });

  it('ブロックが減ったら取り除く', () => {
    painted(['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n', '<p data-line="4">c</p>\n']);

    view.patch(['<p data-line="0">a</p>\n', '<p data-line="2">c</p>\n'], null);

    expect(tops().map((e) => e.textContent)).toEqual(['a', 'c']);
  });

  it('先頭が data-line を持たない生の HTML でも差分で反映する', () => {
    painted(['<div class="x">raw</div>\n', '<p data-line="2">b</p>\n']);
    const [raw] = tops();

    const result = view.patch(['<div class="x">raw</div>\n', '<p data-line="2">B</p>\n'], null);

    expect(result).toBe('patched');
    expect(tops()[0]).toBe(raw);
    expect(tops().map((e) => e.textContent)).toEqual(['raw', 'B']);
  });

  it('Front Matter の変化を反映する', () => {
    painted(['<p data-line="3">a</p>\n'], frontMatterCodeHtml('title: x'));

    view.patch(['<p data-line="3">a</p>\n'], frontMatterCodeHtml('title: y'));
    expect(el.querySelector('.mx-front-matter')?.textContent).toBe('title: y');

    view.patch(['<p data-line="0">a</p>\n'], null);
    expect(el.querySelector('.mx-front-matter')).toBeNull();

    view.patch(['<p data-line="3">a</p>\n'], frontMatterCodeHtml('title: z'));
    expect(el.firstElementChild?.className).toBe('mx-front-matter');
  });

  it('Front Matter が変わっていなければ要素を残す', () => {
    painted(['<p data-line="3">a</p>\n'], frontMatterCodeHtml('title: x'));
    const before = el.querySelector('.mx-front-matter');
    before?.querySelector('code')?.replaceChildren('highlighted');

    view.patch(['<p data-line="3">b</p>\n'], frontMatterCodeHtml('title: x'));

    expect(el.querySelector('.mx-front-matter')).toBe(before);
  });

  it('Front Matter の見せ方が変わったら作り直す', () => {
    painted(['<p data-line="3">a</p>\n'], frontMatterCodeHtml('title: x'));

    view.patch(['<p data-line="3">a</p>\n'], '<div class="mx-front-matter"><table></table></div>');

    expect(el.querySelectorAll('.mx-front-matter')).toHaveLength(1);
    expect(el.querySelector('.mx-front-matter table')).not.toBeNull();
  });

  it('サニタイズを通す', () => {
    painted(['<p data-line="0">a</p>\n']);

    view.patch(['<p data-line="0">a<img src="x" onerror="alert(1)"></p>\n'], null);

    expect(el.querySelector('img')?.hasAttribute('onerror')).toBe(false);
  });

  describe('対応が取れないときは全体を同期的に描画し直す', () => {
    it('差し替える部分が閉じていない生の HTML で終わり、後ろに残す要素がある', () => {
      painted(['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n', '<p data-line="4">c</p>\n']);

      const result = view.patch(
        ['<p data-line="0">A</p>\n<div>\n', '<p data-line="2">b</p>\n', '<p data-line="4">c</p>\n'],
        null,
      );

      expect(result).toBe('repainted');
      expect([...el.querySelectorAll('.mx-content > div > p')].map((p) => p.textContent)).toEqual(['b', 'c']);
    });

    it('空の文書になった', () => {
      painted(['<p data-line="0">a</p>\n']);

      expect(view.patch([], null)).toBe('repainted');
      expect(el.querySelector('.mx-content')).toBeNull();
    });
  });

  describe('生の HTML が複数のブロックを包む (#148 / #159)', () => {
    const WRAPPED = [
      '<div align="center">\n',
      '<h2 data-line="2">title</h2>\n',
      '<p data-line="4">lead</p>\n</div>\n',
      '<p data-line="8">a</p>\n',
      '<p data-line="10">b</p>\n',
    ];

    it('包んでいる要素の外を編集しても、包んでいる要素は作り直さない', () => {
      painted(WRAPPED);
      const [wrapper, a] = tops();

      const result = view.patch([...WRAPPED.slice(0, 4), '<p data-line="10">B</p>\n'], null);

      expect(result).toBe('patched');
      const after = tops();
      expect(after[0]).toBe(wrapper);
      expect(after[1]).toBe(a);
      expect(after[2]?.textContent).toBe('B');
    });

    it('包んでいる要素より後で行が増えても、data-line を書き換えて残す', () => {
      painted(WRAPPED);
      const [wrapper, a, b] = tops();

      view.patch([...WRAPPED.slice(0, 3), '<p data-line="8">a\nx</p>\n', '<p data-line="11">b</p>\n'], null);

      const after = tops();
      expect(after[0]).toBe(wrapper);
      expect(after[1]).not.toBe(a);
      expect(after[2]).toBe(b);
      expect(after[2]?.getAttribute('data-line')).toBe('11');
    });

    it('包んでいる要素より前で行が増えると、中の data-line まで書き換える', () => {
      painted([
        '<p data-line="0">x</p>\n',
        '<p data-line="2">y</p>\n<div align="center">\n',
        '<h2 data-line="4">title</h2>\n',
        '<p data-line="6">lead</p>\n</div>\n',
      ]);
      const [, y, wrapper] = tops();

      const result = view.patch(
        [
          '<p data-line="0">x\nz</p>\n',
          '<p data-line="3">y</p>\n<div align="center">\n',
          '<h2 data-line="5">title</h2>\n',
          '<p data-line="7">lead</p>\n</div>\n',
        ],
        null,
      );

      expect(result).toBe('patched');
      const after = tops();
      expect(after[1]).toBe(y);
      expect(after[1]?.getAttribute('data-line')).toBe('3');
      expect(after[2]).toBe(wrapper);
      expect([...(wrapper?.querySelectorAll('[data-line]') ?? [])].map((e) => e.getAttribute('data-line'))).toEqual([
        '5',
        '7',
      ]);
    });

    it('包んでいる要素の中を編集すると、包んでいる要素ごと差し替える', () => {
      painted(WRAPPED);
      const [wrapper, a] = tops();

      const result = view.patch([WRAPPED[0] ?? '', '<h2 data-line="2">TITLE</h2>\n', ...WRAPPED.slice(2)], null);

      expect(result).toBe('patched');
      const after = tops();
      expect(after).toHaveLength(3);
      expect(after[0]).not.toBe(wrapper);
      expect(after[0]?.querySelector('h2')?.textContent).toBe('TITLE');
      expect(after[1]).toBe(a);
    });

    it('閉じていない要素が末尾まで包んでいても、差分で反映する', () => {
      const open = [
        '<p data-line="0">a</p>\n',
        '<p data-line="2">b</p>\n<div>\n',
        '<p data-line="4">c</p>\n',
        '<p data-line="6">d</p>\n',
      ];
      painted(open);
      const [a] = tops();

      const result = view.patch([...open.slice(0, 3), '<p data-line="6">D</p>\n'], null);

      expect(result).toBe('patched');
      expect(tops()[0]).toBe(a);
      expect([...el.querySelectorAll('.mx-content > div > p')].map((p) => p.textContent)).toEqual(['c', 'D']);
    });

    it('閉じていない要素の後ろへ足したブロックは、その要素の中に入る', () => {
      const open = ['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n<div>\n'];
      painted(open);

      view.patch([...open, '<p data-line="4">c</p>\n'], null);

      expect(el.querySelector('.mx-content > div > p')?.textContent).toBe('c');
    });
  });

  it('先頭のブロックが DOM に何も残さなくても差分で反映する', () => {
    painted(['<!-- note -->\n', '<p data-line="2">a</p>\n', '<p data-line="4">b</p>\n']);
    const [a] = tops();

    const result = view.patch(['<!-- note -->\n', '<p data-line="2">a</p>\n', '<p data-line="4">B</p>\n'], null);

    expect(result).toBe('patched');
    expect(tops()[0]).toBe(a);
    expect(tops().map((e) => e.textContent)).toEqual(['a', 'B']);
  });

  it('描き直した後は再び差分で反映できる', () => {
    painted(['<p data-line="0">a</p>\n', '<p data-line="2">b</p>\n']);
    const opened = ['<p data-line="0">A</p>\n<div>\n', '<p data-line="2">b</p>\n'];
    expect(view.patch(opened, null)).toBe('repainted');
    const [a] = tops();

    expect(view.patch(['<p data-line="0">A</p>\n', '<p data-line="2">c</p>\n'], null)).toBe('patched');
    expect(view.patch(['<p data-line="0">A</p>\n', '<p data-line="2">d</p>\n'], null)).toBe('patched');
    expect(tops()[0]).not.toBe(a);
    expect(tops().map((e) => e.textContent)).toEqual(['A', 'd']);
  });

  it('後処理で置き換わった生の HTML も、古い要素を残さずに差し替える', () => {
    painted(['<img src="a.png">\n', '<p data-line="2">b</p>\n']);
    el.querySelector('img')?.replaceWith(document.createElement('span'));

    view.patch(['<img src="b.png">\n', '<p data-line="2">b</p>\n'], null);

    expect(el.querySelector('span')).toBeNull();
    expect(el.querySelectorAll('img')).toHaveLength(1);
  });
});

function numbered(count: number, text = 'x'): string[] {
  return Array.from({ length: count }, (_, i) => `<p data-line="${String(i)}">${text}${String(i)}</p>\n`);
}

const LONG = FIRST_CHUNK_BLOCKS + CHUNK_BLOCKS + 10;

describe('段階的描画', () => {
  it('先頭だけを同期で入れ、残りは idle で入れる', async () => {
    const done = view.replace(numbered(LONG), null);
    expect(tops()).toHaveLength(FIRST_CHUNK_BLOCKS);

    await expect(done).resolves.toBe(true);
    expect(tops().map((e) => e.textContent)).toEqual(numbered(LONG).map((_, i) => `x${String(i)}`));
  });

  it('次の描画が始まったら、前の描画は続きを入れない', async () => {
    const done = view.replace(numbered(LONG), null);
    void view.replace(['<p>new</p>'], null);

    await expect(done).resolves.toBe(false);
    expect(el.textContent).toBe('new');
  });

  it('消した後に続きを入れない', async () => {
    const done = view.replace(numbered(LONG), null);
    view.clear();

    await expect(done).resolves.toBe(false);
    expect(el.childNodes).toHaveLength(0);
  });

  it('途中で差分を反映しても、描画済みの要素を残して最後まで入れる', async () => {
    const done = view.replace(numbered(LONG), null);
    const before = tops();
    const next = numbered(LONG);
    next[LONG - 1] = '<p data-line="999">end</p>\n';

    expect(view.patch(next, null)).toBe('patched');

    await expect(done).resolves.toBe(false);
    expect(tops()).toHaveLength(LONG);
    expect(tops().slice(0, FIRST_CHUNK_BLOCKS)).toEqual(before);
    expect(tops().at(-1)?.textContent).toBe('end');
  });

  it('段階的に入れた後も差分で反映できる', async () => {
    await view.replace(numbered(LONG), null);
    const before = tops();
    const next = numbered(LONG);
    next[100] = '<p data-line="100">changed</p>\n';

    expect(view.patch(next, null)).toBe('patched');
    expect(tops().filter((e, i) => e !== before[i])).toHaveLength(1);
  });

  it('空の文書では何も入れない', async () => {
    await expect(view.replace([], null)).resolves.toBe(true);
    expect(el.childNodes).toHaveLength(0);
  });
});

describe('extend', () => {
  it('描画済みの先頭を残し、残りを足す', async () => {
    void view.replace(numbered(10), null);
    const before = tops();

    await expect(view.extend(numbered(LONG), null)).resolves.toBe(true);

    expect(tops()).toHaveLength(LONG);
    expect(tops().slice(0, 10)).toEqual(before);
  });

  it('先頭だけでは違う結果になっていたブロックを差し替える', async () => {
    void view.replace([...numbered(9), '<p data-line="9">[a][b]</p>\n'], null);
    const before = tops();

    await view.extend([...numbered(9), '<p data-line="9"><a href="#">a</a></p>\n', ...numbered(3, 'y')], null);

    expect(tops().slice(0, 9)).toEqual(before.slice(0, 9));
    expect(tops()[9]?.textContent).toBe('a');
    expect(tops()).toHaveLength(13);
  });
});

describe('Front Matter (F-VIEW-09)', () => {
  it('本文の前に置く', () => {
    painted(['<p>body</p>'], frontMatterCodeHtml('title: x'));
    expect(el.firstElementChild?.className).toBe('mx-front-matter');
    expect(el.firstElementChild?.textContent).toBe('title: x');
  });

  it('中身は HTML として解釈しない', () => {
    painted(['<p>body</p>'], frontMatterCodeHtml('<script>alert(1)</script>'));
    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('.mx-front-matter')?.textContent).toContain('<script>');
  });

  it('サニタイズを通す', () => {
    painted(['<p>body</p>'], '<div class="mx-front-matter"><img src="x" onerror="alert(1)"></div>');
    expect(el.querySelector('img')?.hasAttribute('onerror')).toBe(false);
  });
});

describe('描画経路のサニタイズ', () => {
  it('replace を通した時点でスクリプトが消えている', () => {
    painted(['<p>ok</p><script>alert(1)</script>']);
    expect(el.querySelector('script')).toBeNull();
    expect(el.textContent).toBe('ok');
  });
});
