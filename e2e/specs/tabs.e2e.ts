import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { Key } from 'webdriverio';

import { editorText, enterEditMode, openViaForward, typeAtEnd } from '../helpers/app';
import { WORK_DIR, WORK_DOC, writeFile } from '../helpers/fixtures';

const SECOND_DOC = WORK_DOC.replace('doc.md', 'second.md');

const NESTED_DOC = path.join(WORK_DIR, 'nested', 'buried.md');

async function tabCount(): Promise<number> {
  return browser.execute(() => document.querySelectorAll('.mx-tab').length);
}

async function tabNames(): Promise<string[]> {
  return browser.execute(() =>
    [...document.querySelectorAll('.mx-tab__name')].map((element) => element.textContent ?? ''),
  );
}

async function activeTabName(): Promise<string> {
  return browser.execute(() => document.querySelector('.mx-tab--active .mx-tab__name')?.textContent ?? '');
}

async function tabCenters(): Promise<{ x: number; y: number }[]> {
  return browser.execute(() =>
    [...document.querySelectorAll('.mx-tab__label')].map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }),
  );
}

async function openLeftPane(): Promise<void> {
  const open = await browser.execute(() => document.querySelector('.mx-leftpane') !== null);
  if (!open) await browser.keys([Key.Control, Key.Shift, 'b']);
}

async function treeNames(): Promise<string[]> {
  return browser.execute(() =>
    [...document.querySelectorAll('.mx-tree__name')].map((element) => element.textContent ?? ''),
  );
}

async function paletteNames(): Promise<string[]> {
  return browser.execute(() =>
    [...document.querySelectorAll('.mx-palette__text')].map((element) => element.textContent ?? ''),
  );
}

async function statusBarText(): Promise<string> {
  return browser.execute(() => document.querySelector('.mx-statusbar')?.textContent ?? '');
}

async function statusBarPath(): Promise<string> {
  return browser.execute(() => document.querySelector('.mx-statusbar__path')?.textContent ?? '');
}

describe('タブ', () => {
  before(async () => {
    writeFile(SECOND_DOC, { content: `# second\n\n2 枚目\n` });
    await openViaForward(WORK_DOC, '本文です。');
  });

  it('1 枚でもタブを出す', async () => {
    expect(await tabNames()).toEqual(['doc.md']);
    expect(await activeTabName()).toBe('doc.md');
  });

  it('フルパスはステータスバーに出る', async () => {
    expect(await statusBarPath()).toBe(WORK_DOC);
  });

  it('argv 転送は 2 枚目のタブとして開く', async () => {
    await openViaForward(SECOND_DOC, '2 枚目');

    await browser.waitUntil(async () => (await tabCount()) === 2, {
      timeout: 20_000,
      timeoutMsg: 'タブが 2 枚にならなかった',
    });
    expect(await tabNames()).toEqual(['doc.md', 'second.md']);
    expect(await activeTabName()).toBe('second.md');
  });

  it('同じファイルを転送しても増えず、そのタブへ戻る', async () => {
    await openViaForward(WORK_DOC, '本文です。');

    expect(await tabNames()).toEqual(['doc.md', 'second.md']);
    expect(await activeTabName()).toBe('doc.md');
  });

  it('Ctrl+Tab で次のタブへ移る', async () => {
    await browser.keys([Key.Control, Key.Tab]);

    await browser.waitUntil(async () => (await activeTabName()) === 'second.md', {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+Tab で切り替わらなかった',
    });
  });

  it('Ctrl+1 で 1 番目のタブへ移る', async () => {
    await browser.keys([Key.Control, '1']);

    await browser.waitUntil(async () => (await activeTabName()) === 'doc.md', {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+1 で切り替わらなかった',
    });
  });

  it('Ctrl+W で閉じると 1 枚に戻る', async () => {
    await browser.keys([Key.Control, 'w']);

    await browser.waitUntil(async () => (await tabCount()) === 1, {
      timeout: 10_000,
      timeoutMsg: 'Ctrl+W で閉じられなかった',
    });
    expect(await activeTabName()).toBe('second.md');
  });

  it('Ctrl+Shift+T で閉じたタブが戻る', async () => {
    await browser.keys([Key.Control, Key.Shift, 't']);

    await browser.waitUntil(async () => (await tabCount()) === 2, {
      timeout: 20_000,
      timeoutMsg: '閉じたタブが戻らなかった',
    });
    expect(await activeTabName()).toBe('doc.md');
  });
});

describe('タブごとの Undo', () => {
  it('別のタブで Undo しても、他のファイルの本文が入らない', async () => {
    await enterEditMode();
    await typeAtEnd('ZZZ');
    await browser.waitUntil(
      async () => {
        const typed = await editorText();
        return typed.includes('ZZZ');
      },
      {
        timeout: 10_000,
        timeoutMsg: '打った文字が入らなかった',
      },
    );

    const names = await tabNames();
    await browser.keys([Key.Control, String(names.indexOf('second.md') + 1)]);
    await browser.waitUntil(async () => (await activeTabName()) === 'second.md', {
      timeout: 10_000,
      timeoutMsg: 'タブが切り替わらなかった',
    });
    await browser.keys([Key.Control, 'z']);
    await browser.pause(300);

    const text = await editorText();
    expect(text).toContain('2 枚目');
    expect(text).not.toContain('本文です。');
    expect(text).not.toContain('ZZZ');
  });
});

/** NOTE: `disable_drag_drop_handler()` を呼べず HTML5 の drag イベントは使えないため、ポインタで並べ替える。 */
describe('タブの並べ替え', () => {
  it('押せば、そのタブが表示される', async () => {
    const names = await tabNames();
    const current = await activeTabName();
    const other = names.findIndex((name) => name !== current);
    await $$('.mx-tab__label')[other]?.click();

    await browser.waitUntil(async () => (await activeTabName()) === names[other], {
      timeout: 10_000,
      timeoutMsg: '押しても切り替わらなかった',
    });
  });

  it('掴んで隣へ動かすと並びが入れ替わる', async () => {
    const before = await tabNames();
    expect(before).toHaveLength(2);

    const [from, to] = await tabCenters();
    if (from === undefined || to === undefined) throw new Error('タブの位置が取れなかった');

    await browser
      .action('pointer')
      .move({ x: Math.round(from.x), y: Math.round(from.y) })
      .down()
      // しきい値（6px）を超えるまでは動かないため、先に少しだけ動かす。
      .move({ x: Math.round(from.x) + 20, y: Math.round(from.y) })
      .move({ x: Math.round(to.x) + 20, y: Math.round(to.y) })
      .up()
      .perform();

    await browser.waitUntil(
      async () => {
        const names = await tabNames();
        return names[0] === before[1];
      },
      { timeout: 10_000, timeoutMsg: '並びが入れ替わらなかった' },
    );
    expect(await tabNames()).toEqual([before[1], before[0]]);
  });
});

describe('コマンドパレット', () => {
  it('Ctrl+Shift+P で開き、コマンドが並ぶ', async () => {
    await browser.keys([Key.Control, Key.Shift, 'p']);

    await browser.waitUntil(
      async () => {
        const count = await browser.execute(() => document.querySelectorAll('.mx-palette__list button').length);
        return count > 0;
      },
      { timeout: 20_000, timeoutMsg: 'パレットが開かなかった' },
    );
  });

  it('打つと絞り込まれ、Enter で実行される', async () => {
    const before = await statusBarText();

    await browser.keys('拡大');
    await browser.keys([Key.Enter]);

    await browser.waitUntil(
      async () => {
        const after = await statusBarText();
        return after !== before;
      },
      { timeout: 10_000, timeoutMsg: 'パレットから実行しても倍率が変わらなかった' },
    );

    await browser.keys([Key.Control, '0']);
  });

  it('Escape で閉じる', async () => {
    await browser.keys([Key.Control, Key.Shift, 'p']);
    await browser.keys([Key.Escape]);

    const open = await browser.execute(() => document.querySelector('.mx-palette') !== null);
    expect(open).toBe(false);
  });
});

describe('ファイルツリー', () => {
  it('表示中のファイルのフォルダを開くと、その隣が並ぶ', async () => {
    await openLeftPane();

    // NOTE: ファイルを開いただけでは基点が決まらない（F-NAV-03）。
    // 「フォルダを開く」はネイティブダイアログを通るため、空状態の導線から決める。
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const button = document.querySelector('.mx-explorer__action--secondary');
          if (!(button instanceof HTMLElement)) return false;
          button.click();
          return true;
        }),
      { timeout: 10_000, timeoutMsg: '「表示中のファイルのフォルダを開く」が無い' },
    );

    await browser.waitUntil(
      async () => {
        const names = await treeNames();
        return names.includes('doc.md');
      },
      { timeout: 20_000, timeoutMsg: 'ファイルツリーが出なかった' },
    );

    const names = await treeNames();
    expect(names).toContain('second.md');
  });

  it('押すとタブとして開く', async () => {
    await browser.execute(() => {
      const item = [...document.querySelectorAll('.mx-tree__item')].find((element) =>
        (element.textContent ?? '').includes('second.md'),
      );
      if (item instanceof HTMLElement) item.click();
    });

    // NOTE: 枚数は既に条件を満たしていることがあるため、表示中のタブが変わるのを待つ。
    await browser.waitUntil(
      async () => {
        const name = await activeTabName();
        return name === 'second.md';
      },
      { timeout: 20_000, timeoutMsg: 'ツリーから開けなかった' },
    );
  });

  it('Ctrl+Shift+E でツリーへフォーカスが移る', async () => {
    await browser.keys([Key.Control, Key.Shift, 'e']);

    await browser.waitUntil(
      async () => browser.execute(() => document.activeElement?.classList.contains('mx-tree__item') === true),
      { timeout: 20_000, timeoutMsg: 'ツリーへフォーカスが移らなかった' },
    );
  });
});

describe('クイックオープン', () => {
  before(() => {
    mkdirSync(path.dirname(NESTED_DOC), { recursive: true });
    writeFile(NESTED_DOC, {
      content: `# buried

下の階層
`,
    });
  });

  it('Ctrl+P で開き、下の階層のファイルまで並ぶ', async () => {
    await browser.keys([Key.Control, 'p']);

    await browser.waitUntil(
      async () => {
        const names = await paletteNames();
        return names.includes('buried.md');
      },
      { timeout: 20_000, timeoutMsg: 'クイックオープンに下の階層のファイルが出なかった' },
    );
  });

  it('絞り込んで Enter で開く', async () => {
    await browser.keys('buried');
    await browser.keys([Key.Enter]);

    await browser.waitUntil(async () => (await activeTabName()) === 'buried.md', {
      timeout: 20_000,
      timeoutMsg: 'クイックオープンから開けなかった',
    });
  });

  it('Escape で閉じる', async () => {
    await browser.keys([Key.Control, 'p']);
    await browser.keys([Key.Escape]);

    const open = await browser.execute(() => document.querySelector('.mx-palette') !== null);
    expect(open).toBe(false);
  });
});
