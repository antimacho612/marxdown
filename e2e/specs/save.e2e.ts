import { Key } from 'webdriverio';

import {
  clickNoticeAction,
  editorText,
  enterEditMode,
  isDirtyShown,
  noticeText,
  openViaForward,
  saveAndWaitClean,
  typeAtEnd,
  waitForEditorText,
  waitForNotice,
} from '../helpers/app';
import { readBytes, toBytes, WORK_DOC, writeFile, type FixtureShape } from '../helpers/fixtures';

async function replaceOnDiskAndWait(shape: FixtureShape, expected: string): Promise<void> {
  writeFile(WORK_DOC, shape);
  await waitForEditorText(expected);
}

before(async () => {
  await openViaForward(WORK_DOC, '本文です。');
  await enterEditMode();
});

describe('保存', () => {
  it('打つと未保存の印が出る (F-EDIT-03)', async () => {
    expect(await isDirtyShown()).toBe(false);

    await typeAtEnd('X');
    await browser.waitUntil(() => isDirtyShown(), { timeout: 10_000, timeoutMsg: '印が出なかった' });
  });

  it('保存すると印が消え、打った内容がディスクに載る', async () => {
    await saveAndWaitClean();

    const expected: FixtureShape = { content: '# E2E\n\n本文です。\nX', eol: 'lf', bom: false };
    expect(readBytes(WORK_DOC).equals(toBytes(expected))).toBe(true);
  });

  it('2 回目の保存も衝突しない（mtime を更新し忘れていない）', async () => {
    await typeAtEnd('Y');
    await saveAndWaitClean();

    const expected: FixtureShape = { content: '# E2E\n\n本文です。\nXY', eol: 'lf', bom: false };
    expect(readBytes(WORK_DOC).equals(toBytes(expected))).toBe(true);
    expect(await noticeText()).not.toContain('別のプロセス');
  });
});

describe('CRLF と BOM を保つ (F-EDIT-14 / N-CMP-03)', () => {
  before(async () => {
    await replaceOnDiskAndWait({ content: '# CRLF\n\n本文\n', eol: 'crlf', bom: true }, 'CRLF');
  });

  it('CRLF + BOM のファイルを編集して保存しても、その姿のまま', async () => {
    await typeAtEnd('Z');
    await saveAndWaitClean();

    const expected: FixtureShape = { content: '# CRLF\n\n本文\nZ', eol: 'crlf', bom: true };
    const actual = readBytes(WORK_DOC);

    expect(actual.equals(toBytes(expected))).toBe(true);
    expect(actual.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    expect(actual.includes(Buffer.from('\r\n'))).toBe(true);
  });
});

describe('保存の衝突 (N-REL-01, N-REL-02)', () => {
  before(async () => {
    await replaceOnDiskAndWait({ content: '# 衝突\n\n本文\n' }, '衝突');
  });

  it('編集中に外部変更が来ても、黙って読み直さない', async () => {
    await typeAtEnd('編集中');
    await browser.waitUntil(() => isDirtyShown(), { timeout: 10_000 });

    writeFile(WORK_DOC, { content: '# 外から\n\n書き換えた\n' });

    await waitForNotice('外部で変更されました');

    expect(await editorText()).toContain('編集中');
  });

  it('そのまま保存しようとすると衝突として弾かれ、ディスクは変わらない', async () => {
    const before = readBytes(WORK_DOC);

    await browser.keys([Key.Control, 's']);
    await waitForNotice('保存できませんでした');

    expect(readBytes(WORK_DOC).equals(before)).toBe(true);
    expect(await isDirtyShown()).toBe(true);
  });

  it('「上書き保存」を選ぶと、こちらの内容で書き換わる', async () => {
    await clickNoticeAction('上書き保存');

    await browser.waitUntil(async () => !(await isDirtyShown()), {
      timeout: 20_000,
      timeoutMsg: '上書きしても未保存の印が消えなかった',
    });

    const saved = readBytes(WORK_DOC).toString('utf8');
    expect(saved).toContain('編集中');
    expect(saved).not.toContain('書き換えた');
  });
});
