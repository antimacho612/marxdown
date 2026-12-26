import { Key } from 'webdriverio';

import {
  activeLineText,
  editorScrollTop,
  enterEditMode,
  focusEditorSurface,
  isSearchPanelOpen,
  openViaForward,
  scrollEditorToEnd,
  scrollEditorToTop,
} from '../helpers/app';
import { WORK_DOC } from '../helpers/fixtures';

async function currentMode(): Promise<string> {
  return browser.execute(() => document.documentElement.dataset['mxMode'] ?? '');
}

async function previewScrollTop(): Promise<number> {
  return browser.execute(() => document.querySelector('#mx-preview')?.scrollTop ?? -1);
}

async function positions(): Promise<{ editor: number; preview: number }> {
  return { editor: await editorScrollTop(), preview: await previewScrollTop() };
}

/** NOTE: Monaco 側と違い、通常のスクロール要素なので `scrollTop` への代入で `scroll` が発火する。 */
async function scrollPreviewTo(top: number): Promise<void> {
  await browser.execute((to: number) => {
    const element = document.querySelector('#mx-preview');
    if (element) element.scrollTop = to;
  }, top);
}

async function resetBoth(): Promise<void> {
  await scrollEditorToTop();
  await scrollPreviewTo(0);
  await releaseLead();
}

/** NOTE: `SUPPRESS_MS` の間は追随しないため、反対側を動かす前に必ず待つ。 */
async function releaseLead(): Promise<void> {
  await browser.pause(400);
}

async function waitForFollow(side: 'editor' | 'preview', from: number): Promise<void> {
  await browser.waitUntil(
    async () => {
      const at = await positions();
      return Math.abs(at[side] - from) > 8;
    },
    { timeout: 10_000, timeoutMsg: `${side} が追随しなかった` },
  );
}

const DOC = ['# 見出し', '', '```', ...Array.from({ length: 60 }, (_, i) => `行 ${i + 1}`), '```', '', '終わり'].join(
  '\n',
);

before(async () => {
  await openViaForward(WORK_DOC, '本文です。');
  await enterEditMode();
  await focusEditorSurface();
  await browser.keys([Key.Control, 'a']);
  await browser.keys(DOC);
});

describe('Split に入る (F-MODE-03)', () => {
  it('Ctrl+\\ で Split になり、両方の面が出る', async () => {
    await browser.keys([Key.Control, '\\']);

    await browser.waitUntil(async () => (await currentMode()) === 'split', {
      timeout: 10_000,
      timeoutMsg: 'Split へ入らなかった',
    });

    const visible = await browser.execute(() => ({
      editor: (document.querySelector('#mx-editor')?.getBoundingClientRect().width ?? 0) > 0,
      preview: (document.querySelector('#mx-preview')?.getBoundingClientRect().width ?? 0) > 0,
      divider: document.querySelectorAll('.mx-split-divider').length,
    }));

    expect(visible).toEqual({ editor: true, preview: true, divider: 1 });
  });

  it('分割比が列幅に効いている', async () => {
    const ratio = await browser.execute(() => {
      const editor = document.querySelector('#mx-editor')?.getBoundingClientRect().width ?? 0;
      const preview = document.querySelector('#mx-preview')?.getBoundingClientRect().width ?? 0;
      return editor / (editor + preview);
    });

    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.6);
  });
});

describe('スクロール同期 (F-MODE-05)', () => {
  it('エディターを動かすとプレビューが追随する', async () => {
    await resetBoth();

    await scrollEditorToEnd();
    await waitForFollow('preview', 0);
  });

  it('プレビューを動かすとエディターが追随する', async () => {
    await resetBoth();

    await scrollPreviewTo(500);
    await waitForFollow('editor', 0);
  });

  it('動かした側が動かされ返さない', async () => {
    await resetBoth();
    await scrollEditorToEnd();
    await waitForFollow('preview', 0);

    const settled = await positions();
    await browser.pause(500);
    const later = await positions();

    expect(Math.abs(later.editor - settled.editor)).toBeLessThan(20);
  });

  it('同期を切ると追随しない', async () => {
    await browser.execute(() => {
      const button = [...document.querySelectorAll('.mx-statusbar__button')].find((el) =>
        (el.textContent ?? '').includes('スクロール同期'),
      );
      if (button instanceof HTMLElement) button.click();
    });

    await resetBoth();
    await scrollEditorToEnd();
    await browser.pause(500);

    const at = await positions();
    expect(at.preview).toBe(0);

    await browser.execute(() => {
      const button = [...document.querySelectorAll('.mx-statusbar__button')].find((el) =>
        (el.textContent ?? '').includes('スクロール同期'),
      );
      if (button instanceof HTMLElement) button.click();
    });
  });
});

describe('双方向ジャンプ', () => {
  it('プレビューをダブルクリックすると、エディターのその行へカーソルが移る', async () => {
    await resetBoth();

    await browser.execute(() => {
      const last = [...document.querySelectorAll('#mx-preview [data-line]')].at(-1);
      last?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    await browser.waitUntil(
      async () => {
        const line = await activeLineText();
        return line.includes('終わり');
      },
      { timeout: 10_000, timeoutMsg: 'エディターの該当行へ移らなかった' },
    );
  });
});

describe('Split の検索 (F-VIEW-10 / F-EDIT-05)', () => {
  async function isPreviewFindOpen(): Promise<boolean> {
    return browser.execute(() => document.querySelectorAll('.mx-search').length === 1);
  }

  it('エディターにフォーカスがあるとエディター検索が開く', async () => {
    await focusEditorSurface();
    await browser.keys([Key.Control, 'f']);

    await browser.waitUntil(() => isSearchPanelOpen(), {
      timeout: 10_000,
      timeoutMsg: 'エディターの検索が開かなかった',
    });
    expect(await isPreviewFindOpen()).toBe(false);
  });

  it('プレビューを触ってから押すと本文検索に入れ替わる', async () => {
    await $('#mx-preview').click();
    await browser.keys([Key.Control, 'f']);

    await browser.waitUntil(() => isPreviewFindOpen(), {
      timeout: 10_000,
      timeoutMsg: 'プレビュー内検索が開かなかった',
    });

    await browser.waitUntil(async () => !(await isSearchPanelOpen()), {
      timeout: 10_000,
      timeoutMsg: 'エディターの検索が閉じなかった',
    });
  });

  it('Escape で閉じてから次へ進む', async () => {
    await browser.keys([Key.Escape]);
    await browser.waitUntil(async () => !(await isPreviewFindOpen()), {
      timeout: 10_000,
      timeoutMsg: 'プレビュー内検索が閉じなかった',
    });
  });
});

describe('モードの順送り (F-MODE-06)', () => {
  it('Ctrl+Shift+M で Preview → Edit → Split と回る', async () => {
    for (const expected of ['preview', 'edit', 'split']) {
      await browser.keys([Key.Control, Key.Shift, 'm']);
      await browser.waitUntil(async () => (await currentMode()) === expected, {
        timeout: 10_000,
        timeoutMsg: `${expected} へ回らなかった`,
      });
    }
  });
});
