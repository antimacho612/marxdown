import { Key } from 'webdriverio';

import { editorContentText, mountedEditorCount, openViaForward, waitForEditorMounted } from '../helpers/app';
import { WORK_DOC } from '../helpers/fixtures';

async function pressTogglePreview(): Promise<void> {
  await browser.keys([Key.Control, Key.Shift, 'v']);
}

async function mode(): Promise<string> {
  return browser.execute(() => document.documentElement.dataset['mxMode'] ?? '');
}

describe('Preview と Edit を行き来する', () => {
  before(async () => {
    await openViaForward(WORK_DOC, '本文です。');
  });

  it('起動直後は Preview で、エディターは載っていない', async () => {
    expect(await mode()).toBe('preview');
    expect(await mountedEditorCount()).toBe(0);
  });

  it('Ctrl+Shift+V で Edit に入り、エディターが載る', async () => {
    await pressTogglePreview();

    await browser.waitUntil(async () => (await mode()) === 'edit', {
      timeout: 20_000,
      timeoutMsg: 'Edit へ切り替わらなかった',
    });

    await waitForEditorMounted();
  });

  it('エディターに読み込んだ本文が入っている', async () => {
    const text = await editorContentText();
    expect(text).toContain('本文です。');
  });

  it('ステータスバーの表示が Edit になる', async () => {
    await expect($('.mx-statusbar')).toHaveText(expect.stringContaining('Edit'));
  });

  it('もう一度押すと Preview に戻り、エディターは壊されない', async () => {
    await pressTogglePreview();

    await browser.waitUntil(async () => (await mode()) === 'preview', {
      timeout: 20_000,
      timeoutMsg: 'Preview へ戻らなかった',
    });

    expect(await mountedEditorCount()).toBe(1);
  });
});
