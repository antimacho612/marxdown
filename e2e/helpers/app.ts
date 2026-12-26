/**
 * NOTE: msedgedriver は `tauri:options.args` を Chromium のスイッチとして解釈し、パスを `--c:\work\doc.md` に書き換える。
 * ファイルは引数で渡せないため、単一インスタンスへの argv 転送で開く（ADR-0004）。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Key } from 'webdriverio';

const here = path.dirname(fileURLToPath(import.meta.url));

export const APP = path.resolve(here, '..', '..', 'src-tauri', 'target', 'release', 'marxdown.exe');

export function forwardOpen(target: string): void {
  const child = spawn(APP, [target], { detached: true, stdio: 'ignore' });
  child.unref();
}

async function waitForShell(): Promise<void> {
  await browser.waitUntil(() => browser.execute(() => document.querySelector('.mx-statusbar') !== null), {
    timeout: 30_000,
    interval: 100,
    timeoutMsg: 'シェルが描かれなかった',
  });
}

async function documentAppeared(expected: string, timeout: number): Promise<boolean> {
  try {
    await browser.waitUntil(
      async () => {
        const text = await browser.execute(() => document.querySelector('#mx-preview .mx-content')?.textContent ?? '');
        return text.includes(expected);
      },
      { timeout, interval: 200 },
    );
    return true;
  } catch {
    return false;
  }
}

export async function openViaForward(target: string, expected: string): Promise<void> {
  await waitForShell();

  forwardOpen(target);
  if (await documentAppeared(expected, 30_000)) return;

  throw new Error(`argv 転送で "${target}" が開かなかった`);
}

export async function currentMode(): Promise<string> {
  return browser.execute(() => document.documentElement.dataset['mxMode'] ?? '');
}

/** NOTE: Monaco は `document.body` 直下にも `.monaco-editor` を置くため、クラス名だけではマウントを判定できない。 */
export const EDITOR_DOM = {
  root: '#mx-editor .monaco-editor',
  content: '#mx-editor .view-lines',
  line: '#mx-editor .view-line',
  cursor: '#mx-editor .cursors-layer .cursor',
  linesContent: '#mx-editor .lines-content',
  findWidget: '#mx-editor .find-widget.visible',
  findPart: '.find-part',
  replacePart: '.replace-part',
} as const;

export async function mountedEditorCount(): Promise<number> {
  return browser.execute((selector: string) => document.querySelectorAll(selector).length, EDITOR_DOM.root);
}

export async function waitForEditorMounted(): Promise<void> {
  await browser.waitUntil(async () => (await mountedEditorCount()) === 1, {
    timeout: 30_000,
    timeoutMsg: 'エディターが載らなかった',
  });
}

export async function focusEditorSurface(): Promise<void> {
  await $(EDITOR_DOM.content).click();
}

export async function editorContentText(): Promise<string> {
  return browser.execute(
    (selector: string) => (document.querySelector(selector)?.textContent ?? '').replaceAll('\u{A0}', ' '),
    EDITOR_DOM.content,
  );
}

/**
 * NOTE: Monaco は行の要素を使い回すため、DOM の順は表示順と一致しない。
 * 空白は U+00A0 で描画される。
 * 仮想化により、画面外の行は含まれない。
 */
export async function editorText(): Promise<string> {
  return browser.execute(
    (selector: string) =>
      [...document.querySelectorAll(selector)]
        .map((element) => ({
          // eslint-disable-next-line unicorn/prefer-number-coercion -- `20px` の単位を除くために必要
          top: Number.parseFloat((element as HTMLElement).style.top) || 0,
          text: (element.textContent ?? '').replaceAll('\u{A0}', ' '),
        }))
        .toSorted((a, b) => a.top - b.top)
        .map((entry) => entry.text)
        .join('\n'),
    EDITOR_DOM.line,
  );
}

/** NOTE: Monaco の現在行の強調は本文と別の要素にあるため、同じ `style.top` を持つ行を探す。 */
export async function activeLineText(): Promise<string> {
  return browser.execute(
    (lineSelector: string, cursorSelector: string) => {
      const cursor = document.querySelector(cursorSelector);
      if (!(cursor instanceof HTMLElement)) return '';
      const found = [...document.querySelectorAll(lineSelector)].find(
        (element) => (element as HTMLElement).style.top === cursor.style.top,
      );
      return (found?.textContent ?? '').replaceAll('\u{A0}', ' ');
    },
    EDITOR_DOM.line,
    EDITOR_DOM.cursor,
  );
}

export async function isSearchPanelOpen(): Promise<boolean> {
  return browser.execute((selector: string) => document.querySelectorAll(selector).length === 1, EDITOR_DOM.findWidget);
}

export async function focusedFindField(): Promise<string> {
  return browser.execute(
    (findPart: string, replacePart: string) => {
      const active = document.activeElement;
      if (!(active instanceof Element)) return '';
      if (active.closest(replacePart)) return 'replace';
      if (active.closest(findPart)) return 'search';
      return '';
    },
    EDITOR_DOM.findPart,
    EDITOR_DOM.replacePart,
  );
}

/** NOTE: Monaco は `scrollTop` を使わず、中身の `top` をずらしてスクロールを表す。 */
export async function editorScrollTop(): Promise<number> {
  return browser.execute((selector: string) => {
    const element = document.querySelector(selector);
    if (!(element instanceof HTMLElement)) return -1;
    // eslint-disable-next-line unicorn/prefer-number-coercion -- `-200px` の単位を除くために必要
    return -(Number.parseFloat(element.style.top) || 0);
  }, EDITOR_DOM.linesContent);
}

/** NOTE: Monaco のコンテナの `scrollTop` へ代入しても動かないため、実際の打鍵で移動する。 */
export async function scrollEditorToEnd(): Promise<void> {
  await focusEditorSurface();
  await browser.keys([Key.Control, Key.End]);
}

export async function scrollEditorToTop(): Promise<void> {
  await focusEditorSurface();
  await browser.keys([Key.Control, Key.Home]);
}

export async function enterEditMode(): Promise<void> {
  if ((await currentMode()) === 'edit') return;

  await browser.keys([Key.Control, Key.Shift, 'v']);
  await browser.waitUntil(async () => (await currentMode()) === 'edit', {
    timeout: 20_000,
    timeoutMsg: 'Edit へ切り替わらなかった',
  });
  await waitForEditorMounted();
}

export async function typeAtEnd(text: string): Promise<void> {
  await focusEditorSurface();
  await browser.keys([Key.Control, 'End']);
  await browser.keys(text);
}

export async function isDirtyShown(): Promise<boolean> {
  return browser.execute(() => document.querySelector('.mx-tab__dirty') !== null);
}

export async function saveAndWaitClean(): Promise<void> {
  await browser.keys([Key.Control, 's']);
  await browser.waitUntil(async () => !(await isDirtyShown()), {
    timeout: 20_000,
    timeoutMsg: '保存しても未保存の印が消えなかった',
  });
}

export async function noticeText(): Promise<string> {
  return browser.execute(() => document.querySelector('.mx-notice')?.textContent ?? '');
}

export async function clickNoticeAction(label: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((text: string) => {
        const button = [...document.querySelectorAll('.mx-notice__action')].find(
          (el) => (el.textContent ?? '').trim() === text,
        );
        if (!(button instanceof HTMLElement)) return false;
        button.click();
        return true;
      }, label),
    { timeout: 10_000, timeoutMsg: `通知バーに「${label}」が無い` },
  );
}

export async function waitForNotice(needle: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const text = await noticeText();
      return text.includes(needle);
    },
    { timeout: 20_000, timeoutMsg: `通知バーに「${needle}」が出なかった` },
  );
}

export async function waitForEditorText(needle: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const text = await editorText();
      return text.includes(needle);
    },
    { timeout: 20_000, timeoutMsg: `エディターに「${needle}」が現れなかった` },
  );
}

/** 失敗したときに、アプリの画面が表示されているかと、起動時に受け取った値を調べる。 */
export async function describePage(): Promise<string> {
  const page = await browser.execute(() => {
    const bootstrap = (globalThis as { __MARXDOWN_BOOTSTRAP__?: { session?: string[]; sessionActive?: number } })
      .__MARXDOWN_BOOTSTRAP__;
    return {
      href: location.href,
      readyState: document.readyState,
      visibility: document.visibilityState,
      hasShell: document.querySelector('.mx-statusbar') !== null,
      tabs: [...document.querySelectorAll('.mx-tab__name')].map((element) => element.textContent),
      notice: document.querySelector('.mx-notice')?.textContent ?? null,
      session: bootstrap?.session ?? null,
      sessionActive: bootstrap?.sessionActive ?? null,
    };
  });
  return JSON.stringify(page, null, 2);
}
