// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeStore } from '@/lib/notices.svelte';
import { statusMessage } from '@/lib/status-message.svelte';
import type { DocumentMeta, SaveResult, WriteRequest } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { emptySession } from './document-session.svelte';
import { shown } from './shown.svelte';
import { detachEditor, setDocumentText } from './text';

const readAndOpen = vi.fn((_session: unknown, _path: string) => Promise.resolve({ parseMs: 0, paintMs: 0, blocks: 1 }));

vi.mock('./load', () => ({
  canReread: () => true,
  isOpened: () => true,
  readAndOpen: (session: unknown, path: string) => readAndOpen(session, path),
  rereadOptions: () => ({}),
}));

const { saveAs, saveCurrent } = await import('./save');

const META: DocumentMeta = {
  path: 'C:/notes/a.md',
  eol: 'crlf',
  bom: true,
  encoding: 'shift-jis',
  mtimeMs: 1000,
  size: 10,
  readonly: false,
};

let writes: WriteRequest[] = [];
let result: SaveResult;
let picked: string | null = null;

function stubDisk(): void {
  stubPlatform({
    files: {
      writeDocument: (req: WriteRequest) => {
        writes.push(req);
        return Promise.resolve(result);
      },
      pickSavePath: () => Promise.resolve(picked),
      watchPath: () => Promise.resolve(),
    },
  });
}

beforeEach(() => {
  writes = [];
  picked = null;
  result = { status: 'saved', mtimeMs: 2000, size: 20 };
  readAndOpen.mockClear();
  detachEditor();
  shown.session = emptySession();
  shown.session.meta = { ...META };
  shown.session.textDirty = false;
  shown.session.eolOverride = null;
  noticeStore.current = null;
  statusMessage.clear();
  stubDisk();
});

describe('WriteRequest の組み立て (F-EDIT-14)', () => {
  it('読み込み時の EOL / BOM / エンコーディングをそのまま返す', async () => {
    setDocumentText('本文\n');
    await saveCurrent();

    expect(writes[0]).toEqual({
      path: META.path,
      content: '本文\n',
      eol: 'crlf',
      bom: true,
      encoding: 'shift-jis',
      eolSource: 'C:/notes/a.md',
      expectedMtimeMs: 1000,
    });
  });

  it('EOL の変換を選んでいれば、そちらで書き戻す', async () => {
    setDocumentText('本文\n');
    shown.session.eolOverride = 'lf';
    await saveCurrent();

    expect(writes[0]?.eol).toBe('lf');
    expect(writes[0]?.eolSource).toBeNull();
    expect(shown.session.meta?.eol).toBe('lf');
    expect(shown.session.eolOverride).toBeNull();
    expect(shown.session.isDirty).toBe(false);
  });

  it('いまの本文を送る（控えではなくエディターの内容）', async () => {
    setDocumentText('古い');
    setDocumentText('新しい');
    await saveCurrent();

    expect(writes[0]?.content).toBe('新しい');
  });

  it('何も開いていなければ書きに行かない', async () => {
    shown.session.meta = null;
    expect(await saveCurrent()).toBe(false);
    expect(writes).toHaveLength(0);
  });
});

describe('保存に成功したとき', () => {
  it('mtime を更新する（更新しないと 2 回目が必ず衝突する）', async () => {
    setDocumentText('a');
    await saveCurrent();
    expect(shown.session.meta?.mtimeMs).toBe(2000);

    result = { status: 'saved', mtimeMs: 3000, size: 30 };
    await saveCurrent();
    expect(writes[1]?.expectedMtimeMs).toBe(2000);
  });

  it('サイズも更新する（ステータスバーが古い値を出し続けない）', async () => {
    await saveCurrent();
    expect(shown.session.meta?.size).toBe(20);
  });

  it('ダーティを解除する', async () => {
    shown.session.textDirty = true;
    await saveCurrent();
    expect(shown.session.isDirty).toBe(false);
  });

  it('通知を出さない（うるさくしない）', async () => {
    await saveCurrent();
    expect(noticeStore.current).toBeNull();
  });
});

describe('衝突したとき (N-REL-02)', () => {
  beforeEach(() => {
    result = { status: 'conflict', diskMtimeMs: 9999 };
  });

  it('消えない警告を出し、上書きと再読み込みを選ばせる', async () => {
    await saveCurrent();

    const notice = noticeStore.current;
    expect(notice?.level).toBe('warning');
    expect(notice?.actions?.map((a) => a.label)).toHaveLength(2);
  });

  it('ダーティのまま残す（黙って捨てない）', async () => {
    shown.session.textDirty = true;
    await saveCurrent();
    expect(shown.session.isDirty).toBe(true);
  });

  it('「上書き」でディスクの mtime を据え直して書き直す', async () => {
    await saveCurrent();
    result = { status: 'saved', mtimeMs: 12_345, size: 5 };

    noticeStore.current?.actions?.[0]?.run();
    await vi.waitFor(() => expect(writes).toHaveLength(2));

    expect(writes[1]?.expectedMtimeMs).toBe(9999);
  });

  it('選ばなければ何も起きない', async () => {
    await saveCurrent();
    expect(writes).toHaveLength(1);
    expect(noticeStore.current).not.toBeNull();
  });
});

describe('名前を付けて保存 (F-EDIT-02)', () => {
  it('取り消したら何もしない', async () => {
    picked = null;
    expect(await saveAs()).toBe(false);
    expect(writes).toHaveLength(0);
  });

  it('名前を付けて保存しても、改行は元のファイルから引き継ぐ', async () => {
    picked = 'C:/notes/b.md';
    await saveAs();
    expect(writes[0]?.path).toBe('C:/notes/b.md');
    expect(writes[0]?.eolSource).toBe('C:/notes/a.md');
  });

  it('新規作成として書く（expectedMtimeMs は null）', async () => {
    picked = 'C:/notes/b.md';
    await saveAs();
    expect(writes[0]?.expectedMtimeMs).toBeNull();
    expect(writes[0]?.path).toBe('C:/notes/b.md');
  });

  it('保存できたら、その先を開き直す', async () => {
    picked = 'C:/notes/b.md';
    await saveAs();
    expect(readAndOpen).toHaveBeenCalledWith(shown.session, 'C:/notes/b.md');
  });

  it('衝突したら開き直さない', async () => {
    picked = 'C:/notes/b.md';
    result = { status: 'conflict', diskMtimeMs: 1 };
    await saveAs();
    expect(readAndOpen).not.toHaveBeenCalled();
  });

  it('まだ保存していない文書では、Ctrl+S が名前を訊きに行く', async () => {
    shown.session.meta = { ...META, path: null, mtimeMs: 0, size: 0 };
    picked = 'C:/notes/新規.md';
    setDocumentText('打った本文\n');

    expect(await saveCurrent()).toBe(true);

    expect(writes[0]?.path).toBe('C:/notes/新規.md');
    expect(writes[0]?.expectedMtimeMs).toBeNull();
    expect(writes[0]?.content).toBe('打った本文\n');
  });

  it('保存先を取り消したら、無題のままで何も書かない', async () => {
    shown.session.meta = { ...META, path: null, mtimeMs: 0, size: 0 };
    picked = null;

    expect(await saveCurrent()).toBe(false);

    expect(writes).toHaveLength(0);
    expect(shown.session.meta?.path).toBeNull();
  });
});
