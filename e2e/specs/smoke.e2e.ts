import { openViaForward } from '../helpers/app';
import { DEFAULT_FIXTURE, readBytes, toBytes, WORK_DOC } from '../helpers/fixtures';

describe('起動して本文が読める', () => {
  before(async () => {
    await openViaForward(WORK_DOC, '本文です。');
  });

  it('argv 転送で開いたファイルの見出しが描かれている', async () => {
    await expect($('#mx-preview .mx-content h1')).toHaveText('E2E');
  });

  it('ステータスバーが EOL とエンコーディングを表示している', async () => {
    await expect($('.mx-statusbar')).toHaveText(/UTF-8[\s\S]*\bLF\b/);
  });

  it('開いただけではディスクのバイト列が変わらない', () => {
    expect(readBytes(WORK_DOC).equals(toBytes(DEFAULT_FIXTURE))).toBe(true);
  });
});
