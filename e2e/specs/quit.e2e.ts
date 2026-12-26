import { Key } from 'webdriverio';

import { enterEditMode, isDirtyShown, openViaForward, typeAtEnd } from '../helpers/app';
import { WORK_DOC } from '../helpers/fixtures';
import { isAppRunning } from '../helpers/process';

describe('未保存のまま終了しようとしたとき', () => {
  before(async () => {
    await openViaForward(WORK_DOC, '本文です。');
    await enterEditMode();
  });

  it('Ctrl+Q で終了せず、プロセスが残る', async () => {
    await typeAtEnd('未保存');
    await browser.waitUntil(() => isDirtyShown(), { timeout: 10_000, timeoutMsg: '未保存の印が出なかった' });

    expect(isAppRunning()).toBe(true);

    // NOTE: ネイティブの確認ダイアログが表示されている間、WebView は応答しない。
    await browser.keys([Key.Control, 'q']);

    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(isAppRunning()).toBe(true);
  });
});
